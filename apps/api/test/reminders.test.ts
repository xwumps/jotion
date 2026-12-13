import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** 1.3.6: Erinnerungen an Datumswerte, je Nutzer, mit Rechteprüfung. */
let app: NestFastifyApplication;
let db: PrismaClient;
let owner: Client;
let member: Client;
let outsider: Client;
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
  owner = o.client;
  ws = o.workspaceId;
  member = (await addMember(app, owner, ws, 'member@test.local')).client;
  const other = await owner.post('/api/workspaces', { name: 'Anderer' });
  outsider = (await addMember(app, owner, other.body.id, 'outsider@test.local')).client;
});

async function setup(scope: 'TEAM' | 'PRIVATE' = 'TEAM') {
  const d = (await owner.post(`/api/workspaces/${ws}/databases`, { scope, title: 'Termine' })).body;
  const date = (
    await owner.post(`/api/databases/${d.id}/properties`, { name: 'Fällig', type: 'date' })
  ).body;
  const text = (
    await owner.post(`/api/databases/${d.id}/properties`, { name: 'Notiz', type: 'text' })
  ).body;
  const row = (await owner.post(`/api/databases/${d.id}/rows`, {})).body;
  const path = `/api/databases/${d.id}/rows/${row.id}/reminders/${date.id}`;
  return { d, date, text, row, path };
}

describe('Erinnerungen', () => {
  it('setzen, lesen, ändern und entfernen, je Nutzer getrennt', async () => {
    const s = await setup();
    expect((await owner.get(s.path)).body).toEqual({ offset: null });
    const put = await owner.put(s.path, { offset: '1d', timeZone: 'Europe/Berlin' });
    expect(put.status).toBe(200);
    expect((await owner.get(s.path)).body).toEqual({ offset: '1d' });
    // Andere Nutzer haben ihre eigene Erinnerung
    expect((await member.get(s.path)).body).toEqual({ offset: null });
    await member.put(s.path, { offset: 'at_event' });
    expect(await db.dateReminder.count({ where: { rowId: s.row.id } })).toBe(2);
    // Ändern setzt den Versandstand zurück
    await db.dateReminder.updateMany({ data: { firedFor: new Date() } });
    await owner.put(s.path, { offset: '2d', timeZone: 'UTC' });
    const r = await db.dateReminder.findFirst({ where: { offset: '2d' } });
    expect(r).toMatchObject({ timeZone: 'UTC', firedFor: null });
    await owner.put(s.path, { offset: null });
    expect((await owner.get(s.path)).body).toEqual({ offset: null });
    expect(await db.dateReminder.count({ where: { rowId: s.row.id } })).toBe(1);
  });

  it('lehnt falsche Eigenschaften, Werte und fremde Nutzer ab', async () => {
    const s = await setup();
    const textPath = s.path.replace(s.date.id, s.text.id);
    expect((await owner.put(textPath, { offset: '1d' })).status).toBe(404);
    expect((await owner.put(s.path, { offset: '3y' })).status).toBe(422);
    expect((await owner.put(s.path, { offset: '1d', extra: 1 })).status).toBe(422);
    expect((await outsider.put(s.path, { offset: '1d' })).status).toBe(404);
    // Private Datenbank des Besitzers: Mitglied sieht sie nicht
    const p = await setup('PRIVATE');
    expect((await member.get(p.path)).status).toBe(404);
  });
});
