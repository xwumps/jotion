import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { compareVersions } from '../src/admin/admin.service';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Phase 12: Admin-Bereich (Status, Sicherungen, Konten) und Prometheus-Metriken. */
let app: NestFastifyApplication;
let owner: Client;
let ws: string;
const BACKUPS = mkdtempSync(join(tmpdir(), 'jotion-backups-'));
// 1.3.13: gemeinsames Verzeichnis mit dem Update-Dienst (hier ohne Dienst nachgestellt)
const UPDATES = mkdtempSync(join(tmpdir(), 'jotion-update-'));
// Phase 12.2: GitHub-Abfrage der Update-Prüfung nachgestellt (kein Netz im Test)
let release: { status: number; body?: unknown } = { status: 404 };
const githubCalls: string[] = [];
/** Weiterleitung von github.com/…/releases/latest (Ausweichweg, wenn die API nicht antwortet) */
let redirect: string | null = null;
const realFetch = globalThis.fetch;
vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith('https://github.com/')) {
    return new Response(null, {
      status: redirect ? 302 : 404,
      headers: redirect ? { location: redirect } : {},
    });
  }
  if (!url.startsWith('https://api.github.com/')) return realFetch(input, init);
  githubCalls.push(url);
  return new Response(JSON.stringify(release.body ?? {}), { status: release.status });
});

beforeAll(async () => {
  process.env.JOTION_BACKUP_DIR = BACKUPS;
  process.env.JOTION_UPDATE_DIR = UPDATES;
  process.env.JOTION_METRICS_TOKEN = 'metrik-geheim';
  ({ app } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  redirect = null;
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
});

describe('Admin-Bereich', () => {
  it('Status mit Prüfungen, Zahlen und Sicherungen; Sicherung anfordern', async () => {
    writeFileSync(join(BACKUPS, 'jotion-20261108-031500-auto.tar'), 'x'.repeat(100));
    writeFileSync(join(BACKUPS, 'jotion-20261109-031500-auto.tar'), 'x'.repeat(200));
    writeFileSync(join(BACKUPS, 'fremd.txt'), 'x');
    writeFileSync(
      join(BACKUPS, 'status.json'),
      JSON.stringify({
        lastRun: '2026-11-09T02:15:00Z',
        ok: true,
        trigger: 'auto',
        file: 'jotion-20261109-031500-auto.tar',
      }),
    );
    const s = (await owner.get('/api/admin/status')).body;
    expect(s.checks.database.status).toBe('ok');
    expect(s.counts).toMatchObject({ users: 1, workspaces: 1 });
    expect(s.storage.databaseBytes).toBeGreaterThan(0);
    expect(s.backups.list.map((b: { name: string }) => b.name)).toEqual([
      'jotion-20261109-031500-auto.tar',
      'jotion-20261108-031500-auto.tar',
    ]);
    expect(s.backups.list[0]).toMatchObject({
      size: 200,
      createdAt: '2026-11-09T03:15:00Z',
      trigger: 'auto',
    });
    expect(s.backups.last).toMatchObject({ ok: true });
    expect((await owner.post('/api/admin/backups')).status).toBe(202);
    expect(readdirSync(BACKUPS)).toContain('.request');
    expect((await owner.get('/api/admin/status')).body.backups.requested).toBe(true);
  });

  it('nur Admins; Konten sperren und Admin-Recht vergeben, letzter Admin bleibt', async () => {
    const m = await addMember(app, owner, ws, 'm@test.local');
    expect((await m.client.get('/api/admin/status')).status).toBe(403);
    expect((await m.client.get('/api/admin/users')).status).toBe(403);
    const users = (await owner.get('/api/admin/users')).body;
    expect(users.map((u: { email: string; isAdmin: boolean }) => [u.email, u.isAdmin])).toEqual([
      ['owner@test.local', true],
      ['m@test.local', false],
    ]);
    const me = users[0].id;
    expect((await owner.patch(`/api/admin/users/${me}`, { disabled: true })).status).toBe(422);
    expect((await owner.patch(`/api/admin/users/${me}`, { isAdmin: false })).status).toBe(422);

    // Sperren beendet Sitzungen sofort
    expect((await m.client.get('/api/auth/me')).status).toBe(200);
    const locked = await owner.patch(`/api/admin/users/${m.userId}`, { disabled: true });
    expect(locked.body.disabled).toBe(true);
    expect((await m.client.get('/api/auth/me')).status).toBe(401);
    const login = await new Client(app).post('/api/auth/login', {
      email: 'm@test.local',
      password: 'sehr-geheimes-passwort',
    });
    expect(login.status).not.toBe(200);
    await owner.patch(`/api/admin/users/${m.userId}`, { disabled: false, isAdmin: true });
    const m2 = new Client(app);
    expect(
      (
        await m2.post('/api/auth/login', {
          email: 'm@test.local',
          password: 'sehr-geheimes-passwort',
        })
      ).status,
    ).toBe(200);
    expect((await m2.get('/api/admin/status')).status).toBe(200);
  });
});

describe('Update-Hinweis', () => {
  it('neues Release erscheint, höchstens eine Abfrage pro Tag', async () => {
    githubCalls.length = 0;
    release = {
      status: 200,
      body: { tag_name: 'v99.0.0', html_url: 'https://github.com/xwumps/jotion/releases/v99.0.0' },
    };
    const s = (await owner.get('/api/admin/status')).body;
    expect(s.update).toEqual({
      latest: '99.0.0',
      url: 'https://github.com/xwumps/jotion/releases/v99.0.0',
      available: true,
    });
    await owner.get('/api/admin/status');
    expect(githubCalls).toEqual(['https://api.github.com/repos/xwumps/jotion/releases/latest']);
  });

  it('kein Release oder nicht erreichbar: kein Hinweis', async () => {
    release = { status: 404 };
    expect((await owner.get('/api/admin/status')).body.update).toBeNull();
  });

  it('Nach Updates suchen: fragt sofort, Fehlschlag lässt das bekannte Release stehen', async () => {
    const body = (v: string) => ({ tag_name: `v${v}`, html_url: `https://example.com/v${v}` });
    release = { status: 200, body: body('0.0.1') };
    expect((await owner.get('/api/admin/status')).body).toMatchObject({
      updateCheck: true,
      update: { available: false },
    });
    // Neues Release kurz nach der täglichen Prüfung
    release = { status: 200, body: body('99.0.0') };
    expect((await owner.get('/api/admin/status')).body.update.available).toBe(false);
    const r = await owner.post('/api/admin/update/check');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ latest: '99.0.0', available: true });
    expect((await owner.get('/api/admin/status')).body.update.latest).toBe('99.0.0');
    release = { status: 503 };
    expect((await owner.post('/api/admin/update/check')).status).toBe(409);
    expect((await owner.get('/api/admin/status')).body.update.latest).toBe('99.0.0');
  });

  it('GitHub-API gebremst (403): Version aus der Weiterleitung der Release-Seite', async () => {
    release = { status: 403, body: { message: 'API rate limit exceeded' } };
    redirect = 'https://github.com/xwumps/jotion/releases/tag/v99.0.0';
    const r = await owner.post('/api/admin/update/check');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ latest: '99.0.0', url: redirect, available: true });
    // Ohne Release leitet GitHub auf die leere Liste weiter
    redirect = 'https://github.com/xwumps/jotion/releases';
    expect((await owner.post('/api/admin/update/check')).status).toBe(409);
  });

  it('Nach Updates suchen: nur Admins, begrenzt', async () => {
    release = { status: 200, body: { tag_name: 'v99.0.0', html_url: 'https://example.com' } };
    const m = await addMember(app, owner, ws, 'm@test.local');
    githubCalls.length = 0;
    expect((await m.client.post('/api/admin/update/check')).status).toBe(403);
    expect(githubCalls).toEqual([]);
    for (let i = 0; i < 20; i++)
      expect((await owner.post('/api/admin/update/check')).status).toBe(200);
    expect((await owner.post('/api/admin/update/check')).status).toBe(429);
    expect(githubCalls).toHaveLength(20);
  });

  it('Versionsvergleich', () => {
    expect(compareVersions('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.9.9', '1.0.0')).toBeLessThan(0);
  });
});

describe('Update aus dem Admin-Bereich', () => {
  /** Lebenszeichen des Update-Dienstes wie in docker/updater/run.sh */
  const ready = (extra: object = { ready: true }, at = new Date()) =>
    writeFileSync(join(UPDATES, 'ready.json'), JSON.stringify({ at: at.toISOString(), ...extra }));

  beforeEach(() => {
    for (const f of readdirSync(UPDATES)) rmSync(join(UPDATES, f), { force: true });
    release = {
      status: 200,
      body: { tag_name: 'v99.0.0', html_url: 'https://github.com/xwumps/jotion/releases/v99.0.0' },
    };
  });

  it('ohne Update-Dienst: nicht verfügbar, Anforderung abgelehnt', async () => {
    const s = (await owner.get('/api/admin/status')).body;
    expect(s.updater).toEqual({
      available: false,
      reason: 'missing',
      requested: false,
      job: null,
      log: [],
    });
    expect((await owner.post('/api/admin/update', {})).status).toBe(409);
    // Veraltetes Lebenszeichen zählt nicht
    ready({ ready: true }, new Date(Date.now() - 5 * 60_000));
    expect((await owner.get('/api/admin/status')).body.updater.reason).toBe('missing');
    expect(existsSync(join(UPDATES, '.request'))).toBe(false);
  });

  it('Dienst meldet Grund (eigener Build, abgeschaltet)', async () => {
    ready({ ready: false, reason: 'source' });
    expect((await owner.get('/api/admin/status')).body.updater).toMatchObject({
      available: false,
      reason: 'source',
    });
    ready({ ready: false, reason: 'disabled' });
    expect((await owner.get('/api/admin/status')).body.updater.reason).toBe('disabled');
    expect((await owner.post('/api/admin/update', {})).status).toBe(409);
  });

  it('Update anfordern: neueste Version, nur einmal gleichzeitig', async () => {
    ready();
    expect((await owner.get('/api/admin/status')).body.updater).toMatchObject({
      available: true,
      reason: null,
    });
    const r = await owner.post('/api/admin/update', {});
    expect(r.status).toBe(202);
    expect(r.body).toEqual({ requested: true, version: '99.0.0' });
    expect(readFileSync(join(UPDATES, '.request'), 'utf8')).toBe('99.0.0');
    expect((await owner.get('/api/admin/status')).body.updater.requested).toBe(true);
    expect((await owner.post('/api/admin/update', {})).status).toBe(409);

    // Dienst hat übernommen: Update läuft, Protokoll sichtbar
    rmSync(join(UPDATES, '.request'));
    writeFileSync(
      join(UPDATES, 'status.json'),
      JSON.stringify({ state: 'running', target: '99.0.0', startedAt: '2026-12-16T10:00:00Z' }),
    );
    writeFileSync(join(UPDATES, 'update.log'), 'Sicherung vor dem Update …\n\nImages laden …\n');
    const s = (await owner.get('/api/admin/status')).body.updater;
    expect(s.job).toEqual({
      state: 'running',
      target: '99.0.0',
      startedAt: '2026-12-16T10:00:00Z',
      finishedAt: null,
      error: null,
    });
    expect(s.log).toEqual(['Sicherung vor dem Update …', 'Images laden …']);
    expect((await owner.post('/api/admin/update', { version: '99.0.0' })).status).toBe(409);
  });

  it('Bestimmte Version; nur neuere, nur gültige Versionsnummern', async () => {
    ready();
    const r = await owner.post('/api/admin/update', { version: '98.1.2' });
    expect(r.status).toBe(202);
    expect(readFileSync(join(UPDATES, '.request'), 'utf8')).toBe('98.1.2');
    rmSync(join(UPDATES, '.request'));
    // Zurück geht nicht (Migrationen nur vorwärts)
    expect((await owner.post('/api/admin/update', { version: '0.0.1' })).status).toBe(422);
    for (const version of ['1.2', '1.2.3; rm -rf /', 'latest', '1.2.3-rc1']) {
      expect((await owner.post('/api/admin/update', { version })).status).toBe(422);
    }
    expect((await owner.post('/api/admin/update', { version: '99.0.0', x: 1 })).status).toBe(422);
    expect(existsSync(join(UPDATES, '.request'))).toBe(false);
  });

  it('ohne bekanntes Release (Update-Prüfung aus oder GitHub nicht erreichbar): abgelehnt', async () => {
    ready();
    release = { status: 404 };
    expect((await owner.post('/api/admin/update', {})).status).toBe(409);
  });

  it('nur Admins', async () => {
    ready();
    const m = await addMember(app, owner, ws, 'm@test.local');
    expect((await m.client.post('/api/admin/update', {})).status).toBe(403);
    expect(existsSync(join(UPDATES, '.request'))).toBe(false);
  });
});

describe('Metriken', () => {
  it('nur mit Token, Prometheus-Textformat', async () => {
    const anon = new Client(app);
    expect((await anon.get('/api/metrics')).status).toBe(401);
    expect((await anon.get('/api/metrics', { authorization: 'Bearer falsch' })).status).toBe(401);
    const r = await app.inject({
      method: 'GET',
      url: '/api/metrics',
      headers: { authorization: 'Bearer metrik-geheim' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('text/plain');
    expect(r.body).toContain('# TYPE jotion_users gauge');
    expect(r.body).toMatch(/^jotion_users 1$/m);
    expect(r.body).toMatch(/^jotion_backup_last_success_timestamp \d+$/m);
  });
});
