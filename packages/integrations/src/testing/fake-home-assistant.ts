import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Fake für die REST-API von Home Assistant: Zustände, Verlauf, Räume (Template) und Dienste.
 * Dienste ändern den Zustand wie die echten, damit Tests das Ergebnis sehen.
 */
export interface FakeHaState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
}

export class FakeHomeAssistant {
  private server: http.Server | null = null;
  url = '';
  token = 'test-token-fuer-home-assistant';
  /** Räume nur für Admin-Konten, wie beim Original */
  admin = true;
  /** Dienste mit Fehler beantworten */
  failServices = false;
  states: FakeHaState[] = [];
  areas: Record<string, string> = {};
  history: Record<string, [Date, string][]> = {};
  /** Aufgerufene Dienste, z. B. ["light.turn_on", { entity_id: … }] */
  services: [string, Record<string, unknown>][] = [];
  /** Pfade aller Anfragen */
  requests: string[] = [];

  add(id: string, state: string, attributes: Record<string, unknown> = {}, area?: string) {
    this.states.push({
      entity_id: id,
      state,
      attributes: { friendly_name: id, ...attributes },
      last_changed: new Date().toISOString(),
    });
    if (area) this.areas[id] = area;
  }

  get(id: string) {
    return this.states.find((s) => s.entity_id === id)!;
  }

  /** Kleine Beispielwohnung mit allen Arten von Geräten */
  seed(run = '') {
    const n = (name: string) => ({ friendly_name: `${name}${run && ` ${run}`}` });
    this.states = [];
    this.areas = {};
    const dim = { supported_color_modes: ['brightness'] };
    this.add('weather.zuhause', 'snowy', {
      ...n('Wetter'),
      temperature: 1.5,
      humidity: 88,
      temperature_unit: '°C',
    });
    this.add('person.alex', 'home', n('Alex'));
    this.add('light.schreibtisch', 'on', { ...n('Schreibtisch'), ...dim, brightness: 128 }, 'Büro');
    this.add('light.decke', 'off', { ...n('Deckenlicht'), ...dim }, 'Büro');
    this.add('scene.lernen', 'unknown', n('Lernen'), 'Büro');
    this.add('script.feierabend', 'off', n('Feierabend'), 'Büro');
    this.add(
      'sensor.temperatur',
      '21.4',
      { ...n('Temperatur'), unit_of_measurement: '°C', device_class: 'temperature' },
      'Büro',
    );
    this.add('switch.drucker', 'off', n('Drucker'), 'Büro');
    const cover = { current_position: 60, supported_features: 15 };
    this.add(
      'cover.rollladen',
      'open',
      { ...n('Rollladen'), ...cover, device_class: 'shutter' },
      'Wohnzimmer',
    );
    this.add(
      'climate.heizung',
      'heat',
      {
        ...n('Heizung'),
        supported_features: 1,
        hvac_action: 'heating',
        current_temperature: 20.5,
        temperature: 21,
        min_temp: 7,
        max_temp: 28,
        target_temp_step: 0.5,
      },
      'Wohnzimmer',
    );
    this.add(
      'media_player.radio',
      'playing',
      {
        ...n('Lautsprecher'),
        supported_features: 1 | 4 | 16 | 32 | 16384,
        volume_level: 0.3,
        media_title: 'Morgenlied',
        media_artist: 'Beispielband',
      },
      'Wohnzimmer',
    );
    this.add(
      'binary_sensor.fenster',
      'on',
      { ...n('Fenster'), device_class: 'window' },
      'Wohnzimmer',
    );
    this.add('lock.haustuer', 'locked', n('Haustür'), 'Flur');
    this.add('alarm_control_panel.haus', 'disarmed', n('Alarmanlage'), 'Flur');
    this.add('cover.garage', 'closed', { ...n('Garage'), ...cover, device_class: 'garage' });
    this.add('automation.intern', 'on', n('Automation'));
    const now = Date.now();
    this.history['sensor.temperatur'] = Array.from({ length: 24 }, (_, i) => [
      new Date(now - (24 - i) * 3_600_000),
      (20 + Math.sin(i / 4) * 1.5).toFixed(1),
    ]);
  }

  /** Startet auf 127.0.0.1; ohne Port auf einem freien */
  async start(port = 0) {
    this.server = http.createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((r) => this.server!.listen(port, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop() {
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()));
    this.server = null;
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const u = new URL(req.url ?? '/', 'http://x');
    this.requests.push(`${req.method} ${u.pathname}`);
    const reply = (status: number, body: unknown) =>
      res
        .writeHead(status, { 'Content-Type': 'application/json' })
        .end(typeof body === 'string' ? body : JSON.stringify(body));
    if (req.headers.authorization !== `Bearer ${this.token}`)
      return reply(401, '401: Unauthorized');
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length
      ? (JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>)
      : {};
    const [, , kind, a, b] = u.pathname.split('/');
    if (req.method === 'GET' && kind === 'states') {
      if (!a) return reply(200, this.states);
      const one = this.states.find((s) => s.entity_id === a);
      return one ? reply(200, one) : reply(404, { message: 'Entity not found.' });
    }
    if (req.method === 'GET' && kind === 'history') {
      const ids = (u.searchParams.get('filter_entity_id') ?? '').split(',');
      const rows = ids
        .filter((id) => this.history[id])
        .map((id) =>
          this.history[id]!.map(([at, state], i) => ({
            ...(i === 0 && { entity_id: id }),
            state,
            last_changed: at.toISOString(),
          })),
        );
      return reply(200, rows);
    }
    if (req.method === 'POST' && kind === 'template') {
      if (!this.admin) return reply(401, '401: Unauthorized');
      const lines = Object.entries(this.areas).map(([id, area]) => `${id}|${area}`);
      return reply(200, lines.join('\n'));
    }
    if (req.method === 'POST' && kind === 'services') {
      this.services.push([`${a}.${b}`, body]);
      if (this.failServices) return reply(500, '500: Internal Server Error');
      this.apply(b!, body);
      return reply(200, []);
    }
    return reply(404, '404: Not Found');
  }

  private apply(service: string, data: Record<string, unknown>) {
    const s = this.get(String(data.entity_id));
    const at = s.attributes;
    if (service === 'turn_on' && !/^(scene|script)\./.test(s.entity_id)) s.state = 'on';
    if (service === 'turn_off') s.state = 'off';
    if (data.brightness_pct) at.brightness = Math.round((Number(data.brightness_pct) / 100) * 255);
    if (service === 'open_cover') [s.state, at.current_position] = ['open', 100];
    if (service === 'close_cover') [s.state, at.current_position] = ['closed', 0];
    if (data.position !== undefined) at.current_position = data.position;
    if (service === 'media_play') s.state = 'playing';
    if (service === 'media_pause') s.state = 'paused';
    if (data.volume_level !== undefined) at.volume_level = data.volume_level;
    if (data.temperature !== undefined) at.temperature = data.temperature;
  }
}
