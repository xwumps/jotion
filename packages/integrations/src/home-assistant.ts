import {
  SMART_ACTIONS,
  smartDomain,
  type SmartAction,
  type SmartActionInput,
  type SmartEntityDto,
  type SmartHomeProblem,
} from '@jotion/shared';
import { NetworkError, SsrfError, type SafeHttpClient } from './safe-http';

/**
 * REST-API von Home Assistant für die App „Zuhause“. Nur feste Pfade, alle Anfragen über den
 * SSRF-geschützten Client. Fehler enthalten nie Antworten oder das Token.
 */
export class SmartHomeError extends Error {
  constructor(readonly reason: SmartHomeProblem) {
    super(`Home Assistant: ${reason}`);
    this.name = 'SmartHomeError';
  }
}

export interface HaState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
}

/** Adresse auf Schema, Host und Port kürzen (kopiert wird oft /lovelace/0); null wenn ungültig */
export function homeAssistantOrigin(raw: string): string | null {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

// Eine Zeile je Gerät: "kennung|Raum"
const AREAS_TEMPLATE =
  "{% for s in states %}{% set a = area_name(s.entity_id) %}{% if a %}{{ s.entity_id ~ '|' ~ a ~ '\\n' }}{% endif %}{% endfor %}";

export class HomeAssistantClient {
  constructor(
    private readonly http: SafeHttpClient,
    private readonly base: string,
    private readonly token: string,
  ) {}

  private async call(path: string, body?: unknown): Promise<string> {
    let res;
    try {
      res = await this.http.fetch(`${this.base}/api/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: 'application/json',
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      const policy = err instanceof SsrfError && !(err instanceof NetworkError);
      throw new SmartHomeError(
        policy && err.message !== 'Host nicht gefunden' ? 'blocked' : 'unreachable',
      );
    }
    if (res.status === 401 || res.status === 403) throw new SmartHomeError('auth');
    if (res.status >= 502 && res.status <= 504) throw new SmartHomeError('unreachable');
    if (res.status < 200 || res.status >= 300 || res.truncated) throw new SmartHomeError('failed');
    return res.body.toString('utf8');
  }

  private async json<T>(path: string, body?: unknown): Promise<T> {
    const text = await this.call(path, body);
    try {
      return JSON.parse(text) as T;
    } catch {
      // Etwas anderes als Home Assistant antwortet auf dieser Adresse
      throw new SmartHomeError('failed');
    }
  }

  async states(): Promise<HaState[]> {
    const list = await this.json<unknown>('states');
    if (!Array.isArray(list)) throw new SmartHomeError('failed');
    return list as HaState[];
  }

  state(id: string): Promise<HaState> {
    return this.json<HaState>(`states/${id}`);
  }

  /** Raum je Gerät; Home Assistant erlaubt das nur Admin-Konten (sonst Fehler „auth“) */
  async areas(): Promise<Map<string, string>> {
    const text = await this.call('template', { template: AREAS_TEMPLATE });
    return new Map(
      text.split('\n').flatMap((line): [string, string][] => {
        const at = line.indexOf('|');
        return at > 0 ? [[line.slice(0, at).trim(), line.slice(at + 1).trim()]] : [];
      }),
    );
  }

  /** Zahlenwerte seit `since`, je Sensor auf `points` gleich lange Abschnitte verteilt */
  async history(ids: string[], since: Date, points: number): Promise<Record<string, number[]>> {
    const query = `filter_entity_id=${ids.join(',')}&minimal_response&no_attributes`;
    const list = await this.json<{ entity_id?: string; state: string; last_changed: string }[][]>(
      `history/period/${since.toISOString()}?${query}`,
    );
    const out: Record<string, number[]> = {};
    for (const rows of Array.isArray(list) ? list : []) {
      const id = rows[0]?.entity_id;
      if (id && ids.includes(id)) out[id] = resample(rows, since.getTime(), Date.now(), points);
    }
    return out;
  }

  async service(domain: string, service: string, data: Record<string, unknown>): Promise<void> {
    await this.call(`services/${domain}/${service}`, data);
  }
}

/** Letzter bekannter Wert am Ende jedes Abschnitts; Lücken am Anfang entfallen */
export function resample(
  rows: { state: string; last_changed: string }[],
  from: number,
  to: number,
  points: number,
): number[] {
  const values = rows
    .map((r) => ({ at: Date.parse(r.last_changed), v: r.state.trim() ? Number(r.state) : NaN }))
    .filter((r) => Number.isFinite(r.v) && Number.isFinite(r.at))
    .sort((a, b) => a.at - b.at);
  const out: number[] = [];
  let i = 0;
  for (let p = 1; p <= points; p++) {
    const end = from + ((to - from) * p) / points;
    while (i < values.length && values[i]!.at <= end) i++;
    if (i > 0) out.push(values[i - 1]!.v);
  }
  return out;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const percent = (v: unknown, of: number): number | null => {
  const n = num(v);
  return n === null ? null : Math.min(100, Math.max(0, Math.round((n / of) * 100)));
};

/** Tore und Türen sind wie Schlösser: Jotion zeigt sie nur an */
const ENTRANCES = ['garage', 'door', 'gate'];

/** Was sich an diesem Gerät bedienen lässt; einzige Quelle für Oberfläche und Prüfung */
export function smartActions(s: HaState): SmartAction[] {
  const domain = smartDomain(s.entity_id);
  if (!domain || s.state === 'unavailable') return [];
  const a = s.attributes;
  const features = num(a.supported_features) ?? 0;
  const has = (bit: number) => (features & bit) !== 0;
  return (SMART_ACTIONS[domain] as readonly SmartAction[]).filter((action) => {
    switch (action) {
      case 'brightness':
        return (
          Array.isArray(a.supported_color_modes) &&
          a.supported_color_modes.some((m) => m !== 'onoff' && m !== 'unknown')
        );
      case 'open':
        return !ENTRANCES.includes(String(a.device_class)) && has(1);
      case 'close':
        return !ENTRANCES.includes(String(a.device_class)) && has(2);
      case 'position':
        return !ENTRANCES.includes(String(a.device_class)) && has(4);
      case 'stop':
        return !ENTRANCES.includes(String(a.device_class)) && has(8);
      case 'temperature':
        return has(1) && num(a.temperature) !== null;
      case 'pause':
        return has(1);
      case 'volume':
        return has(4);
      case 'previous':
        return has(16);
      case 'next':
        return has(32);
      case 'play':
        return has(16384);
      default:
        return true;
    }
  });
}

/** Aktion in den Aufruf eines Dienstes übersetzen; null, wenn das Gerät sie nicht erlaubt */
export function smartCall(
  s: HaState,
  input: SmartActionInput,
): { domain: string; service: string; data: Record<string, unknown> } | null {
  const domain = smartDomain(s.entity_id);
  if (!domain || !smartActions(s).includes(input.action)) return null;
  const call = (service: string, data: Record<string, unknown> = {}) => ({
    domain,
    service,
    data: { entity_id: s.entity_id, ...data },
  });
  switch (input.action) {
    case 'on':
      return call('turn_on');
    case 'off':
      return call('turn_off');
    case 'open':
    case 'close':
    case 'stop':
      return call(`${input.action}_cover`);
    case 'play':
    case 'pause':
      return call(`media_${input.action}`);
    case 'previous':
    case 'next':
      return call(`media_${input.action}_track`);
    case 'brightness':
      return input.value ? call('turn_on', { brightness_pct: input.value }) : call('turn_off');
    case 'position':
      return call('set_cover_position', { position: input.value });
    case 'volume':
      return call('volume_set', { volume_level: input.value / 100 });
    case 'temperature': {
      const min = num(s.attributes.min_temp) ?? 7;
      const max = num(s.attributes.max_temp) ?? 35;
      if (input.value < min || input.value > max) return null;
      return call('set_temperature', { temperature: input.value });
    }
  }
}

/** Nur die Angaben, die die Kacheln brauchen; alle anderen Attribute bleiben auf dem Server */
export function smartEntity(
  s: HaState,
  own: { name: string; area: string | null; favorite: boolean },
): SmartEntityDto {
  const domain = smartDomain(s.entity_id)!;
  const a = s.attributes;
  const level =
    domain === 'light'
      ? percent(a.brightness, 255)
      : domain === 'cover'
        ? percent(a.current_position, 100)
        : domain === 'media_player'
          ? percent(a.volume_level, 1)
          : null;
  const climate = domain === 'climate';
  return {
    id: s.entity_id,
    domain,
    name: str(a.friendly_name) ?? own.name,
    area: own.area,
    favorite: own.favorite,
    state: (climate && s.state !== 'off' && str(a.hvac_action)) || s.state,
    since: s.last_changed ?? null,
    actions: smartActions(s),
    deviceClass: str(a.device_class),
    unit: str(a.unit_of_measurement) ?? str(a.temperature_unit),
    level,
    temperature: climate
      ? num(a.current_temperature)
      : domain === 'weather'
        ? num(a.temperature)
        : null,
    humidity: num(a.humidity),
    target: climate ? num(a.temperature) : null,
    min: num(a.min_temp),
    max: num(a.max_temp),
    step: num(a.target_temp_step),
    media: [str(a.media_title), str(a.media_artist)].filter(Boolean).join(' · ') || null,
  };
}
