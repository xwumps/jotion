import {
  createServer,
  type IncomingHttpHeaders,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Attrappe eines KI-Anbieters für Tests: spricht die Schnittstellen von Anthropic (/v1/messages),
 * OpenAI (/v1/chat/completions) und Ollama (/api/chat), jeweils gestreamt. Was geantwortet wird,
 * bestimmt `reply`; alle Anfragen stehen in `requests`.
 */
export interface FakeAiReply {
  /** Stücke, die nacheinander gesendet werden */
  text?: string[];
  calls?: { name: string; input: Record<string, unknown> }[];
  /** HTTP-Fehler statt einer Antwort */
  error?: { status: number; body: unknown };
  /** Nach dem Text offen lassen (Anhalten testen) */
  hang?: boolean;
  /** Pause zwischen den Stücken */
  delayMs?: number;
}
export interface FakeAiRequest {
  path: string;
  headers: IncomingHttpHeaders;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  /** Letzter Text der Person (ohne Werkzeug-Ergebnisse) */
  lastUser: string;
  /** Texte der Werkzeug-Ergebnisse am Ende des Verlaufs */
  toolResults: string[];
  /** Verbindung wurde vor dem Ende geschlossen */
  aborted: boolean;
}

export class FakeAi {
  requests: FakeAiRequest[] = [];
  models = ['test-gross', 'test-klein'];
  key = 'sk-test-geheim-123';
  reply: (req: FakeAiRequest) => FakeAiReply = () => ({ text: ['Hallo'] });
  private server: Server | null = null;

  async start(port = 0): Promise<string> {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        void this.handle(req.url ?? '', req.headers, raw ? JSON.parse(raw) : null, res);
      });
    });
    await new Promise<void>((r) => this.server!.listen(port, '127.0.0.1', r));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise((r) => (this.server ? this.server.close(r) : r(null)));
  }

  private async handle(
    path: string,
    headers: IncomingHttpHeaders,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body: any,
    res: ServerResponse,
  ): Promise<void> {
    const json = (status: number, value: unknown) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    const ollama = path.startsWith('/api/');
    const sent = headers['x-api-key'] ?? headers.authorization?.replace(/^Bearer /, '');
    if (!ollama && sent !== this.key)
      return void json(401, {
        error: { type: 'authentication_error', message: `Incorrect API key provided: ${sent}` },
      });
    if (path === '/api/tags')
      return void json(200, { models: this.models.map((name) => ({ name })) });
    if (/^\/v1\/models(\?|$)/.test(path))
      return void json(200, { data: this.models.map((id) => ({ id })) });

    const request = describe(path, headers, body);
    this.requests.push(request);
    let ended = false;
    res.on('close', () => (request.aborted = !ended));
    const r = this.reply(request);
    if (r.error) return void json(r.error.status, r.error.body);
    const write =
      path === '/v1/messages' ? anthropic : path === '/v1/chat/completions' ? openai : ollamaChat;
    if (write === ollamaChat && path !== '/api/chat') return void json(404, { error: 'not found' });
    res.writeHead(200, { 'content-type': ollama ? 'application/x-ndjson' : 'text/event-stream' });
    const { start, text, end } = write(res);
    start();
    for (const part of r.text ?? []) {
      text(part);
      await new Promise((done) => setTimeout(done, r.delayMs ?? 0));
    }
    if (r.hang) return;
    end(r.calls ?? []);
    ended = true;
    res.end();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function describe(path: string, headers: IncomingHttpHeaders, body: any): FakeAiRequest {
  let lastUser = '';
  let toolResults: string[] = [];
  for (const m of body?.messages ?? []) {
    if (m.role === 'tool') toolResults.push(m.content);
    else if (Array.isArray(m.content) && m.content[0]?.type === 'tool_result')
      toolResults = m.content.map((c: { content: string }) => c.content);
    else {
      toolResults = [];
      if (m.role === 'user') lastUser = m.content;
    }
  }
  return { path, headers, body, lastUser, toolResults, aborted: false };
}

type Writer = (res: ServerResponse) => {
  start: () => void;
  text: (t: string) => void;
  end: (calls: NonNullable<FakeAiReply['calls']>) => void;
};

const anthropic: Writer = (res) => {
  const send = (e: { type: string } & Record<string, unknown>) =>
    res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  const delta = (index: number, d: object) =>
    send({ type: 'content_block_delta', index, delta: d });
  return {
    start: () => {
      send({ type: 'message_start', message: { id: 'msg_1', content: [] } });
      // Denkblöcke müssen unverändert zurückkommen
      send({
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'thinking', thinking: '' },
      });
      delta(0, { type: 'signature_delta', signature: 'sig-1' });
      send({ type: 'content_block_stop', index: 0 });
      send({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
    },
    text: (t) => delta(1, { type: 'text_delta', text: t }),
    end: (calls) => {
      send({ type: 'content_block_stop', index: 1 });
      calls.forEach((c, n) => {
        const index = n + 2;
        send({
          type: 'content_block_start',
          index,
          content_block: { type: 'tool_use', id: `toolu_${n}`, name: c.name, input: {} },
        });
        const args = JSON.stringify(c.input);
        delta(index, { type: 'input_json_delta', partial_json: args.slice(0, 5) });
        delta(index, { type: 'input_json_delta', partial_json: args.slice(5) });
        send({ type: 'content_block_stop', index });
      });
      send({
        type: 'message_delta',
        delta: { stop_reason: calls.length ? 'tool_use' : 'end_turn' },
        usage: { output_tokens: 1 },
      });
      send({ type: 'message_stop' });
    },
  };
};

const openai: Writer = (res) => {
  const send = (delta: object, finish_reason: string | null = null) =>
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  return {
    start: () => send({ role: 'assistant', content: '' }),
    text: (content) => send({ content }),
    end: (calls) => {
      calls.forEach((c, index) => {
        const args = JSON.stringify(c.input);
        send({
          tool_calls: [{ index, id: `call_${index}`, function: { name: c.name, arguments: '' } }],
        });
        send({ tool_calls: [{ index, function: { arguments: args.slice(0, 5) } }] });
        send({ tool_calls: [{ index, function: { arguments: args.slice(5) } }] });
      });
      send({}, calls.length ? 'tool_calls' : 'stop');
      res.write('data: [DONE]\n\n');
    },
  };
};

const ollamaChat: Writer = (res) => {
  const send = (message: object, rest: object = { done: false }) =>
    res.write(
      `${JSON.stringify({ message: { role: 'assistant', content: '', ...message }, ...rest })}\n`,
    );
  return {
    start: () => {},
    text: (content) => send({ content }),
    end: (calls) => {
      if (calls.length)
        send({
          tool_calls: calls.map((c) => ({ function: { name: c.name, arguments: c.input } })),
        });
      send({}, { done: true, done_reason: 'stop' });
    },
  };
};
