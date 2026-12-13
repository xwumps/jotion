import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, Client, createTestApp, PASSWORD, resetState, setupOwner } from './helpers';

/** 1.2: Registrierung ohne Einladung, Freischaltung durch Admins, eigener Workspace. */
let app: NestFastifyApplication;
let admin: Client;
let adminWs: string;

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  admin = o.client;
  adminWs = o.workspaceId;
});

async function signup(email = 'neu@test.local', name = 'Nora Neu') {
  const c = new Client(app);
  const res = await c.post('/api/auth/signup', { name, email, password: PASSWORD });
  return { c, res };
}

async function pendingId(email: string): Promise<string> {
  const users = (await admin.get('/api/admin/users')).body as {
    id: string;
    email: string;
    pending: boolean;
  }[];
  const u = users.find((x) => x.email === email)!;
  expect(u.pending).toBe(true);
  return u.id;
}

describe('Registrierung mit Freischaltung', () => {
  it('Konto wartet, Login erst nach Freischaltung, dann eigener Workspace', async () => {
    const anon = new Client(app);
    expect((await anon.get('/api/auth/setup-status')).body.registration).toBe('approval');

    const { c, res } = await signup();
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ pending: true });
    // Keine Sitzung
    expect((await c.get('/api/auth/me')).status).toBe(401);

    // Falsches Passwort verrät nichts, richtiges meldet "wartet"
    const wrong = await c.post('/api/auth/login', { email: 'neu@test.local', password: 'falsch' });
    expect(wrong.body.error.code).toBe('invalid_credentials');
    const waiting = await c.post('/api/auth/login', {
      email: 'neu@test.local',
      password: PASSWORD,
    });
    expect(waiting.status).toBe(403);
    expect(waiting.body.error.code).toBe('pending_approval');

    // Admin sieht das wartende Konto zuerst und einen Zähler
    const users = (await admin.get('/api/admin/users')).body;
    expect(users[0]).toMatchObject({ email: 'neu@test.local', pending: true, workspaces: 0 });
    expect((await admin.get('/api/auth/me')).body.pendingApprovals).toBe(1);

    const id = await pendingId('neu@test.local');
    const approved = await admin.post(`/api/admin/users/${id}/approve`);
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ pending: false, workspaces: 1 });
    expect((await admin.get('/api/auth/me')).body.pendingApprovals).toBe(0);
    // Zweimal freischalten legt keinen zweiten Workspace an
    expect((await admin.post(`/api/admin/users/${id}/approve`)).body.workspaces).toBe(1);

    expect(
      (await c.post('/api/auth/login', { email: 'neu@test.local', password: PASSWORD })).status,
    ).toBe(200);
    const me = (await c.get('/api/auth/me')).body;
    expect(me.pendingApprovals).toBeUndefined();
    expect(me.workspaces).toEqual([
      expect.objectContaining({ name: 'Workspace von Nora Neu', role: 'OWNER' }),
    ]);
    // Kein Zugriff auf den Workspace des Admins, und umgekehrt
    const own = me.workspaces[0].id as string;
    expect((await c.get(`/api/workspaces/${adminWs}`)).status).toBe(404);
    expect((await admin.get(`/api/workspaces/${own}`)).status).toBe(404);
    // Weitere eigene Workspaces anlegen
    expect((await c.post('/api/workspaces', { name: 'Zweiter' })).status).toBe(201);
    expect((await c.get('/api/auth/me')).body.workspaces).toHaveLength(2);
  });

  it('Ablehnen löscht das wartende Konto ganz, ein freigeschaltetes wird anonymisiert', async () => {
    await signup();
    const id = await pendingId('neu@test.local');
    expect((await admin.del(`/api/admin/users/${id}`)).status).toBe(204);
    expect(
      (await admin.get('/api/admin/users')).body.some(
        (u: { email: string }) => u.email === 'neu@test.local',
      ),
    ).toBe(false);
    // E-Mail ist wieder frei
    expect((await signup()).res.status).toBe(202);

    const member = await addMember(app, admin, adminWs, 'mitglied@test.local');
    // Über Einladung registrierte Konten sind sofort freigeschaltet
    expect((await member.client.get('/api/auth/me')).status).toBe(200);
    // 1.3.6: Freigeschaltete Konten lassen sich löschen (siehe accounts.test.ts)
    expect((await admin.del(`/api/admin/users/${member.userId}`)).status).toBe(204);
    expect((await member.client.get('/api/auth/me')).status).toBe(401);
  });

  it('Registrierung schließen; nur Admins dürfen freischalten und Einstellungen ändern', async () => {
    const { c } = await signup();
    const id = await pendingId('neu@test.local');
    const member = await addMember(app, admin, adminWs, 'mitglied@test.local');
    expect((await member.client.post(`/api/admin/users/${id}/approve`)).status).toBe(403);
    expect((await member.client.del(`/api/admin/users/${id}`)).status).toBe(403);
    expect(
      (await member.client.patch('/api/admin/settings', { registration: 'closed' })).status,
    ).toBe(403);
    expect((await member.client.get('/api/auth/me')).body.pendingApprovals).toBeUndefined();

    const res = await admin.patch('/api/admin/settings', { registration: 'closed' });
    expect(res.body).toEqual({ registration: 'closed' });
    expect((await admin.get('/api/admin/settings')).body).toEqual({ registration: 'closed' });
    expect((await c.get('/api/auth/setup-status')).body.registration).toBe('closed');
    const closed = await signup('zwei@test.local');
    expect(closed.res.status).toBe(403);
    expect((await admin.patch('/api/admin/settings', { registration: 'offen' })).status).toBe(422);
  });

  it('doppelte E-Mail und ungültige Eingaben', async () => {
    expect((await signup('owner@test.local')).res.status).toBe(409);
    const c = new Client(app);
    expect(
      (await c.post('/api/auth/signup', { name: 'X', email: 'kein-mail', password: PASSWORD }))
        .status,
    ).toBe(422);
    expect(
      (await c.post('/api/auth/signup', { name: 'X', email: 'a@test.local', password: 'kurz' }))
        .status,
    ).toBe(422);
  });
});
