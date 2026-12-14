import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** 1.2: Workspaces löschen (Papierkorb) und wiederherstellen. */
let app: NestFastifyApplication;
let owner: Client;
let ws: string;

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
});

describe('Workspace löschen', () => {
  it('nur Owner, nur mit richtigem Namen; danach für alle unsichtbar', async () => {
    const { client: member } = await addMember(app, owner, ws, 'm@test.local');
    const page = (
      await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Geheim', scope: 'TEAM' })
    ).body;
    const link = (await owner.post(`/api/pages/${page.id}/share-links`)).body;
    const token = link.url.split('/share/')[1];
    const anon = new Client(app);
    expect((await anon.get(`/api/share/${token}`)).status).toBe(200);

    expect((await member.del(`/api/workspaces/${ws}`, { confirmName: 'Team' })).status).toBe(403);
    const wrong = await owner.del(`/api/workspaces/${ws}`, { confirmName: 'Falsch' });
    expect(wrong.status).toBe(422);
    expect((await owner.del(`/api/workspaces/${ws}`, { confirmName: 'Team' })).status).toBe(204);

    for (const c of [owner, member]) {
      expect((await c.get('/api/auth/me')).body.workspaces).toEqual([]);
      expect((await c.get(`/api/workspaces/${ws}`)).status).toBe(404);
      expect((await c.get(`/api/pages/${page.id}`)).status).toBe(404);
    }
    expect((await anon.get(`/api/share/${token}`)).status).toBe(404);

    // Liste gelöschter Workspaces nur für Owner
    expect((await member.get('/api/workspaces/deleted')).body).toEqual([]);
    const deleted = (await owner.get('/api/workspaces/deleted')).body;
    expect(deleted).toHaveLength(1);
    expect(deleted[0].name).toBe('Team');
    const days =
      (Date.parse(deleted[0].purgeAt) - Date.parse(deleted[0].deletedAt)) / (24 * 3600 * 1000);
    expect(days).toBe(30);
  });

  it('Wiederherstellen durch den Owner bringt alles zurück', async () => {
    const { client: member } = await addMember(app, owner, ws, 'm@test.local');
    const page = (
      await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Bleibt', scope: 'TEAM' })
    ).body;
    await owner.del(`/api/workspaces/${ws}`, { confirmName: 'Team' });

    expect((await member.post(`/api/workspaces/${ws}/restore`)).status).toBe(403);
    const restored = await owner.post(`/api/workspaces/${ws}/restore`);
    expect(restored.status).toBe(201);
    expect(restored.body).toMatchObject({ id: ws, name: 'Team', role: 'OWNER' });
    expect((await owner.post(`/api/workspaces/${ws}/restore`)).status).toBe(404);

    for (const c of [owner, member]) {
      expect(
        (await c.get('/api/auth/me')).body.workspaces.map((w: { id: string }) => w.id),
      ).toEqual([ws]);
      expect((await c.get(`/api/pages/${page.id}`)).status).toBe(200);
    }
    expect((await owner.get('/api/workspaces/deleted')).body).toEqual([]);
  });

  it('fremde Workspaces lassen sich weder löschen noch wiederherstellen', async () => {
    const other = await owner.post('/api/workspaces', { name: 'Zweiter' });
    const { client: stranger } = await addMember(app, owner, ws, 's@test.local');
    expect(
      (await stranger.del(`/api/workspaces/${other.body.id}`, { confirmName: 'Zweiter' })).status,
    ).toBe(404);
    await owner.del(`/api/workspaces/${other.body.id}`, { confirmName: 'Zweiter' });
    expect((await stranger.post(`/api/workspaces/${other.body.id}/restore`)).status).toBe(404);
    // Der andere Workspace bleibt nutzbar
    expect(
      (await owner.get('/api/auth/me')).body.workspaces.map((w: { id: string }) => w.id),
    ).toEqual([ws]);
  });
});
