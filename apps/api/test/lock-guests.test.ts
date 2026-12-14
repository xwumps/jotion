import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PermissionLevel } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/**
 * 1.3.9: Sperren nur mit vollen Rechten, gesperrte Seiten nicht in den Papierkorb, Gäste in
 * Personen-Spalten und Freigabelinks mit vollen Rechten.
 */
let app: NestFastifyApplication;
let owner: Client;
let member: Client;
let ws: string;
let memberId: string;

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
  const m = await addMember(app, owner, ws, 'member@test.local');
  member = m.client;
  memberId = m.userId;
});

const share = (pageId: string, level: PermissionLevel) =>
  owner.put(`/api/pages/${pageId}/permissions`, { userId: memberId, level });
const create = (body: object) => owner.post(`/api/workspaces/${ws}/pages`, body);

async function joinLink(pageId: string, level: string, name: string) {
  const link = (await owner.post(`/api/pages/${pageId}/share-links`, { level })).body;
  const guest = new Client(app);
  const token = link.url.split('/share/')[1]!;
  expect((await guest.post(`/api/share/${token}/join`, { name })).status).toBe(200);
  const id = (await guest.get('/api/auth/me')).body.user.id as string;
  return { guest, id, link };
}

describe('Sperren', () => {
  it('nur mit vollen Rechten sperren und entsperren', async () => {
    const page = (await create({ title: 'Liste', scope: 'TEAM' })).body;
    await share(page.id, 'edit');
    const lock = (c: Client, locked: boolean) =>
      c.patch(`/api/pages/${page.id}`, { settings: { locked } });
    expect((await lock(member, true)).status).toBe(403);
    expect((await lock(owner, true)).status).toBe(200);
    expect((await lock(member, false)).status).toBe(403);
    // Andere Einstellungen bleiben mit "bearbeiten" möglich
    expect(
      (await member.patch(`/api/pages/${page.id}`, { settings: { fullWidth: true } })).status,
    ).toBe(200);
    await share(page.id, 'full');
    expect((await lock(member, false)).status).toBe(200);

    const db = (await owner.post(`/api/workspaces/${ws}/databases`, { title: 'DB', scope: 'TEAM' }))
      .body;
    await share(db.id, 'edit');
    expect((await member.get(`/api/databases/${db.id}`)).body.canLock).toBe(false);
    expect((await owner.get(`/api/databases/${db.id}`)).body.canLock).toBe(true);
  });

  it('gesperrte Seiten und Seiten mit gesperrten Unterseiten lassen sich nicht löschen', async () => {
    const parent = (await create({ title: 'Urlaub', scope: 'TEAM' })).body;
    const db = (
      await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Einkauf', parentId: parent.id })
    ).body;
    await owner.patch(`/api/pages/${db.id}`, { settings: { locked: true } });
    expect((await owner.del(`/api/pages/${db.id}`)).status).toBe(403);
    expect((await owner.del(`/api/pages/${parent.id}`)).status).toBe(403);
    // Zeilen einer gesperrten Datenbank bleiben löschbar
    const row = (await owner.post(`/api/databases/${db.id}/rows`, { title: 'Sonnencreme' })).body;
    expect((await owner.del(`/api/pages/${row.id}`)).status).toBe(204);
    await owner.patch(`/api/pages/${db.id}`, { settings: { locked: false } });
    expect((await owner.del(`/api/pages/${parent.id}`)).status).toBe(204);
  });
});

describe('Gäste in Personen-Spalten', () => {
  it('Gast trägt sich ein und erscheint mit Kennzeichen in der Namensliste', async () => {
    const db = (
      await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Einkauf', scope: 'TEAM' })
    ).body;
    const by = (
      await owner.post(`/api/databases/${db.id}/properties`, {
        name: 'Besorgt von',
        type: 'person',
      })
    ).body;
    const row = (await owner.post(`/api/databases/${db.id}/rows`, { title: 'Sonnencreme' })).body;
    const sam = await joinLink(db.id, 'edit', 'Sam Gast');
    const set = await sam.guest.patch(`/api/databases/${db.id}/rows/${row.id}/properties`, {
      values: { [by.id]: [sam.id] },
    });
    expect(set.status).toBe(200);
    expect(set.body.values[by.id]).toEqual([sam.id]);

    // Ohne ?guests=1 bleibt die Liste wie bisher (Einstellungen, Erwähnungen)
    const plain = (await owner.get(`/api/workspaces/${ws}/members`)).body;
    expect(plain.some((m: { userId: string }) => m.userId === sam.id)).toBe(false);
    const people = (await owner.get(`/api/workspaces/${ws}/members?guests=1`)).body;
    expect(people.find((m: { userId: string }) => m.userId === sam.id)).toMatchObject({
      name: 'Sam Gast',
      guest: true,
      email: '',
    });

    // Gäste sehen andere Gäste nur, wenn sie über einen Link auf dieselbe Seite kamen
    const kim = await joinLink(db.id, 'view', 'Kim Gast');
    const other = (await create({ title: 'Anderes', scope: 'TEAM' })).body;
    const lou = await joinLink(other.id, 'edit', 'Lou Gast');
    const names = async (c: Client) =>
      (await c.get(`/api/workspaces/${ws}/members?guests=1`)).body
        .filter((m: { guest?: boolean }) => m.guest)
        .map((m: { name: string }) => m.name)
        .sort();
    expect(await names(kim.guest)).toEqual(['Kim Gast', 'Sam Gast']);
    expect(await names(lou.guest)).toEqual(['Lou Gast']);
    expect(await names(owner)).toEqual(['Kim Gast', 'Lou Gast', 'Sam Gast']);
  });
});

describe('Freigabelink mit vollen Rechten', () => {
  it('Gast sperrt und entsperrt, verwaltet aber keine Freigaben', async () => {
    const page = (await create({ title: 'Plan', scope: 'TEAM' })).body;
    const { guest, link } = await joinLink(page.id, 'full', 'Alex Gast');
    expect(link.level).toBe('full');
    expect((await guest.get(`/api/pages/${page.id}`)).body.level).toBe('full');
    expect(
      (await guest.patch(`/api/pages/${page.id}`, { settings: { locked: true } })).status,
    ).toBe(200);
    expect(
      (await guest.patch(`/api/pages/${page.id}`, { settings: { locked: false } })).status,
    ).toBe(200);
    // Freigaben bleiben Mitgliedern vorbehalten
    expect((await guest.get(`/api/pages/${page.id}/sharing`)).status).toBe(404);
    expect((await guest.post(`/api/pages/${page.id}/share-links`, {})).status).toBe(404);
  });
});
