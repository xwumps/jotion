import { randomUUID } from 'node:crypto';
import { NetworkError, SafeHttpClient, SsrfError } from '@jotion/integrations';
import type { AiErrorReason, AiProviderKind } from '@jotion/shared';

/**
 * Anbindung der KI-Anbieter ohne deren SDKs: ein gemeinsames Format für Nachrichten und Werkzeuge,
 * drei Übersetzungen (Anthropic Messages, OpenAI Chat Completions, Ollama). Alle Anfragen laufen
 * über den SSRF-geschützten Client. Der Schlüssel steht nur in den Headern der Anfrage.
 */
export interface ProviderConfig {
  kind: AiProviderKind;
  baseUrl: string;
  key: string | null;
  model: string;
}

export interface ToolCall {
  id: string;
  name: string;
  /** null: der Anbieter hat ungültiges JSON geliefert */
  input: Record<string, unknown> | null;
}
export interface ToolSpec {
  name: string;
  description: string;
  schema: Record<string, unknown>;
}
export type ModelMessage =
  | { role: 'user'; text: string }
  /** raw: Blöcke in der Form des Anbieters, unverändert zurück (Anthropic, Denkblöcke) */
  | { role: 'assistant'; text: string; calls?: ToolCall[]; raw?: unknown[] }
  | { role: 'tool'; results: { id: string; name: string; text: string; error?: boolean }[] };

export interface ModelRequest {
  system: string;
  messages: ModelMessage[];
  tools?: ToolSpec[];
  /** Letzte Runde: Werkzeuge nennen (die Verläufe brauchen sie), aber nicht mehr aufrufen lassen */
  finish?: boolean;
}
export interface ModelReply {
  text: string;
  calls: ToolCall[];
  raw?: unknown[];
  /** Antwort endete an der Längengrenze */
  cut: boolean;
}

export class ProviderError extends Error {
  constructor(
    readonly reason: AiErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

/** Version der Anthropic-Schnittstelle; seitdem sind temperature, top_p und top_k entfallen */
const ANTHROPIC_VERSION = '2026-10-21';
/** Antwort samt Denken; Anthropic verlangt eine Angabe */
const ANTHROPIC_MAX_TOKENS = 16_000;
const TOTAL_MS = 10 * 60_000;
/** Ein lokales Modell muss erst in den Speicher geladen werden */
const IDLE_MS = 3 * 60_000;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_LINE = 5 * 1024 * 1024;

type Json = Record<string, unknown>;
const isJson = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isJson) : []);

function parseJson(text: string): Json | null {
  try {
    const v: unknown = JSON.parse(text);
    return isJson(v) ? v : null;
  } catch {
    return null;
  }
}

function headers(cfg: ProviderConfig): Record<string, string> {
  if (cfg.kind === 'anthropic')
    return { 'anthropic-version': ANTHROPIC_VERSION, ...(cfg.key ? { 'x-api-key': cfg.key } : {}) };
  return cfg.key ? { Authorization: `Bearer ${cfg.key}` } : {};
}

/** Fehlertext des Anbieters: {error: {message}}, {error: "…"} oder {message} */
function errorText(body: Json | null): string {
  const e = body?.error;
  return str(isJson(e) ? e.message : e) || str(body?.message);
}

/** Verständlicher Grund; der Text des Anbieters nur gekürzt und nie mit Schlüssel */
function httpError(cfg: ProviderConfig, status: number, body: Json | null): ProviderError {
  const raw = errorText(body);
  const type = isJson(body?.error) ? str(body.error.type) + str(body.error.code) : '';
  const detail = (cfg.key ? raw.split(cfg.key).join('***') : raw)
    .replace(/\s+/g, ' ')
    .slice(0, 300);
  if (status === 401 || status === 403 || /authentication|permission|invalid_api_key/.test(type))
    return new ProviderError('key', 'Der Anbieter lehnt den Schlüssel ab');
  if (status === 402 || status === 429 || /rate_limit|quota|billing/.test(type))
    return new ProviderError('limit', 'Limit oder Guthaben beim Anbieter aufgebraucht');
  if (status === 413 || /context|too long|too_large|maximum.{0,20}tokens/i.test(raw + type))
    return new ProviderError('tooLong', 'Der Text ist zu lang für dieses Modell');
  if (status === 404 || /model.{0,80}(not found|not exist|not_found)/i.test(raw + type))
    return new ProviderError('model', 'Modell oder Adresse beim Anbieter nicht gefunden');
  if (status === 503 || status === 529 || /overloaded/.test(type))
    return new ProviderError('overloaded', 'Der Anbieter ist gerade überlastet');
  if (status >= 300 && status < 400)
    return new ProviderError(
      'unreachable',
      'Die Adresse leitet weiter, bitte die Zieladresse eintragen',
    );
  return new ProviderError('other', detail || `Der Anbieter antwortet mit Fehler ${status}`);
}

function networkError(e: unknown): unknown {
  if (e instanceof NetworkError)
    return e.message === 'Zeitüberschreitung'
      ? new ProviderError('timeout', 'Der Anbieter antwortet nicht rechtzeitig')
      : new ProviderError('unreachable', 'Der Anbieter ist nicht erreichbar');
  if (e instanceof SsrfError)
    return e.message === 'Host nicht gefunden'
      ? new ProviderError('unreachable', 'Der Anbieter ist nicht erreichbar')
      : new ProviderError(
          'blocked',
          'Diese Adresse ist nicht erlaubt. Adressen im eigenen Netz müssen in JOTION_SSRF_ALLOWLIST stehen',
        );
  return e;
}

/** Zeilen einer laufenden Antwort */
async function* lines(body: AsyncIterable<Buffer>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = '';
  for await (const chunk of body) {
    rest += decoder.decode(chunk, { stream: true });
    const parts = rest.split('\n');
    rest = parts.pop()!;
    if (rest.length > MAX_LINE) throw new ProviderError('other', 'Unlesbare Antwort des Anbieters');
    yield* parts.map((l) => l.replace(/\r$/, ''));
  }
  rest += decoder.decode();
  if (rest) yield rest;
}

/** JSON aus Server-Sent Events (alle Anbieter schreiben ein Objekt je data-Zeile) */
async function* sse(body: AsyncIterable<Buffer>): AsyncGenerator<Json> {
  for await (const line of lines(body)) {
    if (!line.startsWith('data:')) continue;
    const v = parseJson(line.slice(5));
    if (v) yield v;
  }
}

export class AiProviderClient {
  constructor(private readonly allowlist: string[]) {}

  private http(timeoutMs: number, maxBytes: number): SafeHttpClient {
    return new SafeHttpClient({
      allowlist: this.allowlist,
      userAgent: 'Jotion',
      accept: 'application/json, text/event-stream',
      timeoutMs,
      maxBytes,
      // Der Schlüssel geht nur an die eingetragene Adresse
      maxRedirects: 0,
    });
  }

  /** Modelle, die der Anbieter gerade anbietet */
  async models(cfg: Omit<ProviderConfig, 'model'>): Promise<string[]> {
    const full = { ...cfg, model: '' };
    const path = { anthropic: '/v1/models?limit=1000', openai: '/models', ollama: '/api/tags' };
    let res;
    try {
      res = await this.http(15_000, 5 * 1024 * 1024).get(
        cfg.baseUrl + path[cfg.kind],
        headers(full),
      );
    } catch (e) {
      throw networkError(e);
    }
    const body = parseJson(res.body.toString('utf8'));
    if (res.status !== 200) throw httpError(full, res.status, body);
    const names =
      cfg.kind === 'ollama'
        ? list(body?.models).map((m) => str(m.name))
        : list(body?.data).map((m) => str(m.id));
    if (!body) throw new ProviderError('other', 'Unter dieser Adresse antwortet kein KI-Anbieter');
    const known = [...new Set(names.filter(Boolean))].slice(0, 2000);
    // Anthropic sortiert selbst (neueste zuerst)
    return cfg.kind === 'anthropic' ? known : known.sort((a, b) => a.localeCompare(b));
  }

  async run(
    cfg: ProviderConfig,
    req: ModelRequest,
    onText: (delta: string) => void,
    signal: AbortSignal,
  ): Promise<ModelReply> {
    const adapter = { anthropic, openai, ollama }[cfg.kind];
    try {
      const res = await this.http(TOTAL_MS, MAX_BYTES).stream(
        cfg.baseUrl + adapter.path,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers(cfg) },
          body: JSON.stringify(adapter.body(cfg, req)),
        },
        { signal, idleMs: IDLE_MS },
      );
      if (res.status !== 200) {
        const chunks: Buffer[] = [];
        for await (const c of res.body) if (chunks.push(c) > 50) break;
        throw httpError(cfg, res.status, parseJson(Buffer.concat(chunks).toString('utf8')));
      }
      return await adapter.read(cfg, res.body, onText);
    } catch (e) {
      throw networkError(e);
    }
  }
}

interface Adapter {
  path: string;
  body: (cfg: ProviderConfig, req: ModelRequest) => Json;
  read: (
    cfg: ProviderConfig,
    body: AsyncIterable<Buffer>,
    onText: (delta: string) => void,
  ) => Promise<ModelReply>;
}

const interrupted = () =>
  new ProviderError('unreachable', 'Die Verbindung zum Anbieter ist abgerissen');

// ---------------------------------------------------------------- Anthropic (Messages API)

const anthropic: Adapter = {
  path: '/v1/messages',
  body: (cfg, req) => ({
    model: cfg.model,
    max_tokens: ANTHROPIC_MAX_TOKENS,
    stream: true,
    // Der gleichbleibende Anfang (Werkzeuge, Regeln, Verlauf) wird in der nächsten Runde billiger
    cache_control: { type: 'ephemeral' },
    system: req.system,
    messages: req.messages.map((m) =>
      m.role === 'tool'
        ? {
            role: 'user',
            content: m.results.map((r) => ({
              type: 'tool_result',
              tool_use_id: r.id,
              content: r.text,
              ...(r.error ? { is_error: true } : {}),
            })),
          }
        : { role: m.role, content: m.role === 'assistant' && m.raw ? m.raw : m.text },
    ),
    ...(req.tools?.length
      ? {
          tools: req.tools.map((t) => ({
            name: t.name,
            description: t.description,
            input_schema: t.schema,
          })),
          tool_choice: { type: req.finish ? 'none' : 'auto' },
        }
      : {}),
  }),
  async read(cfg, body, onText) {
    const blocks: Json[] = [];
    const json: string[] = [];
    let text = '';
    let stop = '';
    let done = false;
    for await (const e of sse(body)) {
      const i = Number(e.index);
      if (e.type === 'error') throw httpError(cfg, 500, e);
      else if (e.type === 'content_block_start' && isJson(e.content_block)) {
        blocks[i] = { ...e.content_block };
        json[i] = '';
        // Absätze vor und nach einem Werkzeug nicht aneinanderkleben
        if (e.content_block.type === 'text' && text) {
          text += '\n\n';
          onText('\n\n');
        }
      } else if (e.type === 'content_block_delta' && isJson(e.delta) && blocks[i]) {
        const d = e.delta;
        const b = blocks[i];
        if (d.type === 'text_delta') {
          b.text = str(b.text) + str(d.text);
          text += str(d.text);
          onText(str(d.text));
        } else if (d.type === 'thinking_delta') b.thinking = str(b.thinking) + str(d.thinking);
        else if (d.type === 'signature_delta') b.signature = str(b.signature) + str(d.signature);
        else if (d.type === 'input_json_delta') json[i] += str(d.partial_json);
      } else if (e.type === 'message_delta' && isJson(e.delta))
        stop = str(e.delta.stop_reason) || stop;
      else if (e.type === 'message_stop') done = true;
    }
    if (!done) throw interrupted();
    if (stop === 'refusal')
      throw new ProviderError('refused', 'Der Anbieter hat diese Anfrage abgelehnt');
    const calls: ToolCall[] = [];
    blocks.forEach((b, i) => {
      if (b.type !== 'tool_use') return;
      const input = parseJson(json[i] || '{}');
      b.input = input ?? {};
      calls.push({ id: str(b.id), name: str(b.name), input });
    });
    return {
      text,
      // Nur ein vollständiger Aufruf darf laufen
      calls: stop === 'tool_use' ? calls : [],
      raw: blocks.filter((b) => b.type !== 'text' || str(b.text)),
      cut: stop === 'max_tokens' || stop === 'model_context_window_exceeded',
    };
  },
};

// ---------------------------------------------------------------- OpenAI-kompatibel

const functionTools = (req: ModelRequest) =>
  req.tools!.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.schema },
  }));

const openai: Adapter = {
  path: '/chat/completions',
  body: (cfg, req) => ({
    model: cfg.model,
    stream: true,
    messages: [
      { role: 'system', content: req.system },
      ...req.messages.flatMap((m): Json[] =>
        m.role === 'tool'
          ? m.results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.text }))
          : m.role === 'assistant' && m.calls?.length
            ? [
                {
                  role: 'assistant',
                  content: m.text || null,
                  tool_calls: m.calls.map((c) => ({
                    id: c.id,
                    type: 'function',
                    function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) },
                  })),
                },
              ]
            : [{ role: m.role, content: m.text }],
      ),
    ],
    ...(req.tools?.length
      ? { tools: functionTools(req), tool_choice: req.finish ? 'none' : 'auto' }
      : {}),
  }),
  async read(cfg, body, onText) {
    const calls: { id: string; name: string; args: string }[] = [];
    let text = '';
    let stop = '';
    for await (const e of sse(body)) {
      if (e.error) throw httpError(cfg, Number(isJson(e.error) && e.error.code) || 500, e);
      const choice = list(e.choices)[0];
      if (!choice) continue;
      stop = str(choice.finish_reason) || stop;
      const delta = isJson(choice.delta) ? choice.delta : {};
      if (str(delta.content)) {
        text += str(delta.content);
        onText(str(delta.content));
      }
      for (const c of list(delta.tool_calls)) {
        const i = typeof c.index === 'number' ? c.index : calls.length;
        const f = isJson(c.function) ? c.function : {};
        const call = (calls[i] ??= { id: '', name: '', args: '' });
        call.id ||= str(c.id);
        call.name ||= str(f.name);
        call.args += str(f.arguments);
      }
    }
    if (!stop) throw interrupted();
    if (stop === 'content_filter')
      throw new ProviderError('refused', 'Der Anbieter hat diese Anfrage abgelehnt');
    return {
      text,
      calls:
        stop === 'length'
          ? []
          : calls
              .filter((c) => c?.name)
              .map((c) => ({
                id: c.id || randomUUID(),
                name: c.name,
                input: parseJson(c.args || '{}'),
              })),
      cut: stop === 'length',
    };
  },
};

// ---------------------------------------------------------------- Ollama

const ollama: Adapter = {
  path: '/api/chat',
  body: (cfg, req) => ({
    model: cfg.model,
    stream: true,
    messages: [
      { role: 'system', content: req.system },
      ...req.messages.flatMap((m): Json[] =>
        m.role === 'tool'
          ? m.results.map((r) => ({ role: 'tool', tool_name: r.name, content: r.text }))
          : [
              {
                role: m.role,
                content: m.text,
                ...(m.role === 'assistant' && m.calls?.length
                  ? {
                      tool_calls: m.calls.map((c) => ({
                        function: { name: c.name, arguments: c.input ?? {} },
                      })),
                    }
                  : {}),
              },
            ],
      ),
    ],
    ...(req.tools?.length && !req.finish ? { tools: functionTools(req) } : {}),
  }),
  async read(cfg, body, onText) {
    const calls: ToolCall[] = [];
    let text = '';
    let stop: string | null = null;
    for await (const line of lines(body)) {
      const e = parseJson(line);
      if (!e) continue;
      if (e.error) throw httpError(cfg, 500, e);
      const m = isJson(e.message) ? e.message : {};
      if (str(m.content)) {
        text += str(m.content);
        onText(str(m.content));
      }
      for (const c of list(m.tool_calls)) {
        const f = isJson(c.function) ? c.function : {};
        if (str(f.name))
          calls.push({
            id: randomUUID(),
            name: str(f.name),
            input: isJson(f.arguments) ? f.arguments : null,
          });
      }
      if (e.done === true) stop = str(e.done_reason) || 'stop';
    }
    if (stop === null) throw interrupted();
    return { text, calls: stop === 'length' ? [] : calls, cut: stop === 'length' };
  },
};
