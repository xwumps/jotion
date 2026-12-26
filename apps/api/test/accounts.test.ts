import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, Client, createTestApp, PASSWORD, resetState, setupOwner } from './helpers';

/** 1.3.6: Server-Einladungslinks, Konten löschen (Admin und selbst). */
let app: NestFastifyApplication;
let db: PrismaClient;
let admin: Client;
let adminId: string;
let ws: string;

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  admin = o.client;
  adminId = o.userId;
  ws = o.workspaceId;
});

const codeOf = (url: string) => new URL(url).searchParams.get('code')!;

describe('Server-Einladungslinks', () => {
  it('erstellt ein Konto mit eigenem Workspace, ohne Beitritt zum Workspace des Admins', async () => {
    // Registrierung sonst geschlossen: der Link gilt trotzdem
    await admin.patch('/api/admin/settings', { registration: 'closed' });
    const inv = await admin.post('/api/admin/invites', { note: 'Für Alex', maxUses: 1 });
    expect(inv.status).toBe(201);
    expect(inv.body.url).toMatch(/\/signup\?code=/);
    const code = codeOf(inv.body.url);
    expect((await admin.get('/api/admin/invites')).body).toHaveLength(1);

    const c = new Client(app);
    expect((await c.get(`/api/auth/server-invites/${code}`)).body).toEqual({ valid: true });
    const res = await c.post('/api/auth/signup', {
      name: 'Alex',
      email: 'alex@test.local',
      password: PASSWORD,
      code,
    });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ pending: false });
    const me = (await c.get('/api/auth/me')).body;
    expect(me.workspaces).toHaveLength(1);
    expect(me.workspaces[0].id).not.toBe(ws);
    expect(me.workspaces[0].role).toBe('OWNER');

    // Verbraucht
    expect((await admin.get('/api/admin/invites')).body).toHaveLength(0);
    const again = await new Client(app).post('/api/auth/signup', {
      name: 'Zweite',
      email: 'zwei@test.local',
      password: PASSWORD,
      code,
    });
    expect(again.status).toBe(400);
    expect((await new Client(app).get(`/api/auth/server-invites/${code}`)).status).toBe(400);
  });

  it('nur Admins, und widerrufene Links gelten nicht mehr', async () => {
    const m = await addMember(app, admin, ws, 'member@test.local');
    expect((await m.client.post('/api/admin/invites', {})).status).toBe(403);
    const inv = await admin.post('/api/admin/invites', { maxUses: 5 });
    expect((await admin.del(`/api/admin/invites/${inv.body.id}`)).status).toBe(204);
    const res = await new Client(app).post('/api/auth/signup', {
      name: 'Zu spät',
      email: 'spaet@test.local',
      password: PASSWORD,
      code: codeOf(inv.body.url),
    });
    expect(res.status).toBe(400);
  });
});

describe('Konto löschen durch Admins', () => {
  it('anonymisiert, gibt Workspaces weiter und lässt Team-Inhalte stehen', async () => {
    const m = await addMember(app, admin, ws, 'member@test.local');
    // Eigener Workspace des Mitglieds, darin ein weiteres Mitglied
    const own = (await m.client.post('/api/workspaces', { name: 'Mitglied-WS' })).body.id;
    const other = await addMember(app, m.client, own, 'other@test.local');
    // Workspace nur mit dem Mitglied
    const alone = (await m.client.post('/api/workspaces', { name: 'Allein' })).body.id;
    const team = (
      await m.client.post(`/api/workspaces/${ws}/pages`, { title: 'Teamseite', scope: 'TEAM' })
    ).body;
    const priv = (
      await m.client.post(`/api/workspaces/${ws}/pages`, { title: 'Privat', scope: 'PRIVATE' })
    ).body;
    const child = (
      await m.client.post(`/api/workspaces/${ws}/pages`, { title: 'Kind', parentId: priv.id })
    ).body;

    const habit = await m.client.post(`/api/workspaces/${ws}/habits`, { name: 'Lesen' });
    expect(habit.status).toBe(201);
    const book = await m.client.post(`/api/workspaces/${ws}/library`, {
      kind: 'book',
      title: 'Privates Buch',
    });
    expect(book.status).toBe(201);
    for (const [title, own] of [
      ['Familienrezept', false],
      ['Geheimrezept', true],
    ] as const) {
      const r = await m.client.post(`/api/workspaces/${ws}/recipes`, { title, private: own });
      expect(r.status).toBe(201);
      await m.client.put(`/api/recipes/${r.body.id}/mark`, { favorite: true });
    }
    const training = `/api/workspaces/${ws}/training`;
    const exercise = await m.client.post(`${training}/exercises`, {
      name: 'Eigene Übung',
      muscle: 'core',
      kind: 'reps',
    });
    const items = [{ exercise: exercise.body.id, sets: 1, target: 5, rest: 0 }];
    const plan = await m.client.post(`${training}/plans`, { name: 'Plan', items });
    expect(plan.status).toBe(201);
    const start = { name: 'Plan', planId: plan.body.id, day: '2026-01-05' };
    expect((await m.client.post(`${training}/start`, start)).status).toBe(201);
    expect((await m.client.put(`${training}/goal`, { perWeek: 2 })).status).toBe(204);
    const contact = await m.client.post(`/api/workspaces/${ws}/contacts`, { name: 'Alex' });
    expect(contact.status).toBe(201);
    const person = { name: 'Max', color: 'blue', userId: m.userId };
    expect((await m.client.post(`/api/workspaces/${ws}/family/people`, person)).status).toBe(201);
    await db.cardReview.create({
      data: { userId: m.userId, workspaceId: ws, blockId: 'b1', rating: 3 },
    });

    expect((await admin.del(`/api/admin/users/${m.userId}`)).status).toBe(204);

    // Persönliche Daten der Apps gehen mit
    const mine = { where: { userId: m.userId } };
    expect(await db.habit.count(mine)).toBe(0);
    expect(await db.libraryItem.count(mine)).toBe(0);
    expect(await db.trainingWorkout.count(mine)).toBe(0);
    expect(await db.trainingPlan.count(mine)).toBe(0);
    expect(await db.trainingExercise.count(mine)).toBe(0);
    expect(await db.trainingGoal.count(mine)).toBe(0);
    expect(await db.contact.count(mine)).toBe(0);
    expect(await db.cardReview.count(mine)).toBe(0);
    expect(await db.recipeMark.count(mine)).toBe(0);
    // Gemeinsame Rezepte bleiben, private nicht
    const recipes = await db.recipe.findMany({ where: { workspaceId: ws } });
    expect(recipes.map((r) => r.title)).toEqual(['Familienrezept']);
    // Im Familienplaner bleibt die Person, ohne Verbindung zum Konto
    expect(await db.familyPerson.findMany({ where: { workspaceId: ws } })).toMatchObject([
      { name: 'Max', userId: null },
    ]);

    const u = await db.user.findUniqueOrThrow({ where: { id: m.userId } });
    expect(u.deletedAt).not.toBeNull();
    expect(u.email).toBe(`deleted-${m.userId}@deleted.invalid`);
    expect(u.name).toBe('Gelöschtes Konto');
    // Abgemeldet und nicht mehr in der Liste
    expect((await m.client.get('/api/auth/me')).status).toBe(401);
    const list = (await admin.get('/api/admin/users')).body as { id: string }[];
    expect(list.some((x) => x.id === m.userId)).toBe(false);
    // Team-Seite bleibt, private Seiten im Papierkorb
    expect((await db.page.findUniqueOrThrow({ where: { id: team.id } })).deletedAt).toBeNull();
    for (const id of [priv.id, child.id])
      expect((await db.page.findUniqueOrThrow({ where: { id } })).deletedAt).not.toBeNull();
    // Owner-Rolle geht weiter, allein genutzter Workspace in den Papierkorb
    const ownMembers = await db.workspaceMember.findMany({ where: { workspaceId: own } });
    expect(ownMembers).toEqual([expect.objectContaining({ userId: other.userId, role: 'OWNER' })]);
    expect(
      (await db.workspace.findUniqueOrThrow({ where: { id: alone } })).deletedAt,
    ).not.toBeNull();
    // E-Mail ist wieder frei
    const again = await new Client(app).post('/api/auth/signup', {
      name: 'Neu',
      email: 'member@test.local',
      password: PASSWORD,
    });
    expect(again.status).toBe(202);
  });

  it('nicht das eigene Konto und nur als Admin', async () => {
    const m = await addMember(app, admin, ws, 'member@test.local');
    expect((await admin.del(`/api/admin/users/${adminId}`)).status).toBe(422);
    expect((await m.client.del(`/api/admin/users/${adminId}`)).status).toBe(403);
  });
});

describe('Eigenes Konto löschen', () => {
  it('braucht Namen und Passwort', async () => {
    const m = await addMember(app, admin, ws, 'member@test.local');
    const wrongName = await m.client.del('/api/auth/me', {
      confirmName: 'Falsch',
      password: PASSWORD,
    });
    expect(wrongName.status).toBe(422);
    const wrongPw = await m.client.del('/api/auth/me', { confirmName: 'member', password: 'nein' });
    expect(wrongPw.status).toBe(401);
    const ok = await m.client.del('/api/auth/me', { confirmName: ' Member ', password: PASSWORD });
    expect(ok.status).toBe(204);
    expect((await m.client.get('/api/auth/me')).status).toBe(401);
    expect((await db.user.findUniqueOrThrow({ where: { id: m.userId } })).deletedAt).not.toBeNull();
  });

  it('das letzte Admin-Konto bleibt', async () => {
    const res = await admin.del('/api/auth/me', {
      confirmName: 'Olivia Owner',
      password: PASSWORD,
    });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toContain('letzte Admin');
  });
});
