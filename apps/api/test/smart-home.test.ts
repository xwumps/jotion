import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import { FakeHomeAssistant } from '@jotion/integrations/testing';
import type { SmartCatalogDto, SmartHomeDto } from '@jotion/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Zuhause: Verbindung zu Home Assistant, Auswahl, feste Aktionen und Rechte */
let app: NestFastifyApplication;
let db: PrismaClient;
let ha: FakeHomeAssistant;
let owner: Client;
let other: Client;
let ws: string;

const HOME = '/api/smart-home';
const ENV = {
  JOTION_SSRF_ALLOWLIST: '127.0.0.1',
  JOTION_DEPLOYMENT: 'homeassistant',
  SUPERVISOR_TOKEN: 'supervisor-token',
};

beforeAll(async () => {
  ha = new FakeHomeAssistant();
  await ha.start();
  Object.assign(process.env, ENV, {
    JOTION_INTEGRATION_ENDPOINTS: JSON.stringify({ supervisor: ha.url }),
  });
  ({ app, db } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
  await ha?.stop();
  for (const k of [...Object.keys(ENV), 'JOTION_INTEGRATION_ENDPOINTS']) delete process.env[k];
});
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  other = (await addMember(app, owner, ws, 'max@test.local')).client;
  ha.seed();
  Object.assign(ha, { services: [], requests: [], admin: true, failServices: false });
});
const TOKEN = 'test-token-fuer-home-assistant';
afterEach(() => {
  ha.token = TOKEN;
});

const get = async (c = owner) => (await c.get(HOME)).body as SmartHomeDto;
const connect = (c = owner, url = ha.url, token = TOKEN) =>
  c.put(`${HOME}/connection`, { url, token });
const select = (ids: string[], c = owner) =>
  c.put(`${HOME}/entities`, { entities: ids.map((id) => ({ id })) });
const act = (id: string, body: object, c = owner) => c.post(`${HOME}/entities/${id}/action`, body);
const start = async (ids: string[]) => {
  expect((await connect()).status).toBe(204);
  const res = await select(ids);
  expect(res.status, JSON.stringify(res.body)).toBe(204);
  ha.services = [];
};

describe('Verbindung', () => {
  it('speichert das Token verschlüsselt und gibt es nie zurück', async () => {
    expect(await get()).toMatchObject({ connected: false, supervisor: true, entities: [] });
    // Kopierte Adressen mit Pfad werden gekürzt
    expect((await connect(owner, `${ha.url}/lovelace/0`)).status).toBe(204);
    const res = await owner.get(HOME);
    expect(res.body).toMatchObject({ connected: true, kind: 'token', url: ha.url, problem: null });
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);
    const row = await db.smartHomeConnection.findFirstOrThrow();
    expect(row.secret).toMatch(/^v1:/);
    expect(JSON.stringify(row)).not.toContain(TOKEN);
    expect((await owner.del(`${HOME}/connection`)).status).toBe(204);
    expect((await get()).connected).toBe(false);
  });

  it('nennt den Grund, wenn es nicht klappt', async () => {
    const reason = async (url: string, token = TOKEN) => {
      const res = await connect(owner, url, token);
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).not.toContain(token);
      return res.body.error.details.reason as string;
    };
    expect(await reason(ha.url, 'falsches-token')).toBe('auth');
    // Nicht in der Freigabeliste: es geht keine Anfrage ins eigene Netz
    expect(await reason('http://10.20.30.40:8123')).toBe('blocked');
    expect(await reason('http://169.254.169.254')).toBe('blocked');
    expect(await reason('http://127.0.0.1:1')).toBe('unreachable');
    expect((await connect(owner, 'ftp://127.0.0.1')).status).toBe(422);
    expect((await connect(owner, 'http://alex:geheim@127.0.0.1')).status).toBe(422);
    expect((await connect(owner, ha.url, 'kein token\r\nX: 1')).status).toBe(422);
    expect((await get()).connected).toBe(false);
  });

  it('fragt nach einem abgelehnten Token nicht weiter an', async () => {
    await start(['light.decke']);
    ha.token = 'neues-token-in-home-assistant';
    expect(await get()).toMatchObject({
      problem: 'auth',
      entities: [{ id: 'light.decke', name: 'Deckenlicht', state: 'unavailable', actions: [] }],
    });
    const before = ha.requests.length;
    await get();
    expect((await act('light.decke', { action: 'on' })).status).toBe(400);
    expect(ha.requests.length).toBe(before);
    expect((await connect(owner, ha.url, ha.token)).status).toBe(204);
    expect(await get()).toMatchObject({ problem: null, entities: [{ state: 'off' }] });
  });

  it('über den Supervisor nur für Admins', async () => {
    ha.token = ENV.SUPERVISOR_TOKEN;
    const body = { supervisor: true };
    expect((await other.put(`${HOME}/connection`, body)).status).toBe(403);
    expect((await get(other)).supervisor).toBe(false);
    expect((await owner.put(`${HOME}/connection`, body)).status).toBe(204);
    expect((await select(['light.decke'])).status).toBe(204);
    expect(await get()).toMatchObject({ kind: 'supervisor', url: null, problem: null });
    // Entzogene Admin-Rechte wirken sofort
    await db.user.updateMany({ data: { isAdmin: false } });
    const before = ha.requests.length;
    expect(await get()).toMatchObject({ problem: 'auth' });
    expect((await act('light.decke', { action: 'on' })).status).toBe(400);
    expect(ha.requests.length).toBe(before);
  });
});

describe('Auswahl', () => {
  it('zeigt Geräte mit Raum, behält Reihenfolge und Favoriten', async () => {
    await connect();
    const catalog = (await owner.get(`${HOME}/catalog`)).body as SmartCatalogDto;
    expect(catalog.rooms).toBe(true);
    expect(catalog.entities).toContainEqual({
      id: 'light.decke',
      domain: 'light',
      name: 'Deckenlicht',
      area: 'Büro',
    });
    expect(catalog.entities.some((e) => e.id.startsWith('automation.'))).toBe(false);
    const entities = [
      { id: 'climate.heizung', favorite: true },
      { id: 'light.schreibtisch' },
      { id: 'media_player.radio' },
      { id: 'weather.zuhause' },
    ];
    expect((await owner.put(`${HOME}/entities`, { entities })).status).toBe(204);
    expect((await get()).entities).toMatchObject([
      {
        id: 'climate.heizung',
        area: 'Wohnzimmer',
        favorite: true,
        state: 'heating',
        temperature: 20.5,
        target: 21,
        actions: ['temperature'],
      },
      { id: 'light.schreibtisch', level: 50, actions: ['on', 'off', 'brightness'] },
      { id: 'media_player.radio', level: 30, media: 'Morgenlied · Beispielband' },
      { id: 'weather.zuhause', temperature: 1.5, unit: '°C', actions: [] },
    ]);
    // Schnell hintereinander gespeichert: keine Änderung scheitert an der anderen
    const both = await Promise.all([
      select(['light.schreibtisch', 'climate.heizung']),
      select(['climate.heizung', 'light.schreibtisch']),
    ]);
    expect(both.map((r) => r.status)).toEqual([204, 204]);
    expect((await get()).entities).toHaveLength(2);
    expect((await select(['light.gibt_es_nicht'])).status).toBe(422);
    expect((await select(['automation.intern'])).status).toBe(422);
    expect((await select(['light.decke', 'light.decke'])).status).toBe(422);
  });

  it('kommt ohne Räume aus, wenn das Token keinem Admin gehört', async () => {
    ha.admin = false;
    await connect();
    const catalog = async () => (await owner.get(`${HOME}/catalog`)).body as SmartCatalogDto;
    expect(await catalog()).toMatchObject({ rooms: false });
    await catalog();
    expect(ha.requests.filter((r) => r.includes('template'))).toHaveLength(1);
    expect((await get()).problem).toBeNull();
  });

  it('liefert den Verlauf der ausgewählten Sensoren', async () => {
    await start(['sensor.temperatur', 'light.decke']);
    const history = (await owner.get(`${HOME}/history`)).body as Record<string, number[]>;
    expect(Object.keys(history)).toEqual(['sensor.temperatur']);
    expect(history['sensor.temperatur']!.length).toBeGreaterThan(40);
  });
});

describe('Bedienen', () => {
  it('ruft nur die festen Dienste auf', async () => {
    const ids = [
      'light.schreibtisch',
      'cover.rollladen',
      'climate.heizung',
      'media_player.radio',
      'scene.lernen',
    ];
    await start(ids);
    const steps: [string, object][] = [
      ['light.schreibtisch', { action: 'brightness', value: 80 }],
      ['light.schreibtisch', { action: 'brightness', value: 0 }],
      ['cover.rollladen', { action: 'position', value: 30 }],
      ['climate.heizung', { action: 'temperature', value: 22.5 }],
      ['media_player.radio', { action: 'volume', value: 45 }],
      ['scene.lernen', { action: 'on' }],
    ];
    for (const [id, body] of steps) expect((await act(id, body)).status).toBe(204);
    expect(ha.services).toEqual([
      ['light.turn_on', { entity_id: 'light.schreibtisch', brightness_pct: 80 }],
      ['light.turn_off', { entity_id: 'light.schreibtisch' }],
      ['cover.set_cover_position', { entity_id: 'cover.rollladen', position: 30 }],
      ['climate.set_temperature', { entity_id: 'climate.heizung', temperature: 22.5 }],
      ['media_player.volume_set', { entity_id: 'media_player.radio', volume_level: 0.45 }],
      ['scene.turn_on', { entity_id: 'scene.lernen' }],
    ]);
    ha.failServices = true;
    const res = await act('scene.lernen', { action: 'on' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.reason).toBe('failed');
  });

  it('lehnt alles andere ab', async () => {
    await start([
      'lock.haustuer',
      'alarm_control_panel.haus',
      'cover.garage',
      'light.schreibtisch',
    ]);
    // Schlösser, Alarmanlagen und Tore zeigt Jotion nur an
    for (const id of ['lock.haustuer', 'alarm_control_panel.haus', 'cover.garage'])
      for (const action of ['on', 'off', 'open'])
        expect((await act(id, { action })).status).toBe(403);
    // Aktion passt nicht zur Art, unbekannte Aktion, Zusatzdaten, Werte außerhalb
    expect((await act('light.schreibtisch', { action: 'open' })).status).toBe(403);
    expect((await act('light.schreibtisch', { action: 'toggle' })).status).toBe(422);
    expect((await act('light.schreibtisch', { action: 'on', entity_id: 'all' })).status).toBe(422);
    expect((await act('light.schreibtisch', { action: 'brightness', value: 101 })).status).toBe(
      422,
    );
    // Nicht ausgewählt, auch wenn es das Gerät gibt
    expect((await act('switch.drucker', { action: 'on' })).status).toBe(404);
    expect((await act('light.x%2F..%2F..%2Fconfig', { action: 'on' })).status).toBe(404);
    expect(ha.services).toEqual([]);
  });

  it('hält die Grenzen des Thermostats ein', async () => {
    await start(['climate.heizung']);
    expect((await act('climate.heizung', { action: 'temperature', value: 29 })).status).toBe(403);
    expect(ha.services).toEqual([]);
  });

  it('gehört nur der eigenen Person; Gäste kommen nicht heran', async () => {
    await start(['light.decke']);
    expect(await get(other)).toMatchObject({ connected: false, entities: [] });
    expect((await act('light.decke', { action: 'on' }, other)).status).toBe(404);
    expect((await other.get(`${HOME}/catalog`)).status).toBe(404);
    // Auch mit eigener Verbindung zum selben Haus zählt nur die eigene Auswahl
    await connect(other);
    expect((await act('light.decke', { action: 'on' }, other)).status).toBe(404);

    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Geteilt' })).body.id;
    const link = await owner.post(`/api/pages/${page}/share-links`, { level: 'interact' });
    const guest = new Client(app);
    await guest.post(`/api/share/${link.body.url.split('/share/')[1]}/join`, { name: 'Alex Gast' });
    expect((await guest.get(`/api/pages/${page}`)).status).toBe(200);
    expect((await guest.get(HOME)).status).toBe(404);
    expect((await act('light.decke', { action: 'on' }, guest)).status).toBe(404);
    expect((await new Client(app).get(HOME)).status).toBe(401);
    expect(ha.services).toEqual([]);
  });
});

describe('Fokus-Timer', () => {
  it('löst nur gewählte Szenen und Skripte aus', async () => {
    const run = (event: string) => owner.post(`${HOME}/focus/run`, { event });
    // Ohne Verbindung passiert nichts
    expect((await run('start')).status).toBe(204);
    await start(['scene.lernen', 'script.feierabend', 'light.decke']);
    const set = (s: string | null, e: string | null) =>
      owner.put(`${HOME}/focus`, { start: s, end: e });
    expect((await set('light.decke', null)).status).toBe(422);
    expect((await set('scene.fremd', null)).status).toBe(404);
    expect((await set('scene.lernen', 'script.feierabend')).status).toBe(204);
    expect((await run('start')).status).toBe(204);
    expect((await run('end')).status).toBe(204);
    expect(ha.services.map((s) => s[0])).toEqual(['scene.turn_on', 'script.turn_on']);
    // Aus der Auswahl entfernt: auch im Fokus-Timer weg
    await select(['script.feierabend']);
    expect((await get()).focus).toEqual({ start: null, end: 'script.feierabend' });
  });
});
