import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** 1.3.6: Zeile duplizieren aus dem Zeilenmenü. */
let app: NestFastifyApplication;
let db: PrismaClient;
let owner: Client;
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
  const other = await owner.post('/api/workspaces', { name: 'Anderer' });
  outsider = (await addMember(app, owner, other.body.id, 'outsider@test.local')).client;
});

describe('Zeile duplizieren', () => {
  it('kopiert Titel, Werte und Icon direkt unter das Original, mit neuer ID-Nummer', async () => {
    const d = (await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Aufgaben' })).body;
    const text = (
      await owner.post(`/api/databases/${d.id}/properties`, { name: 'Notiz', type: 'text' })
    ).body;
    const uid = (
      await owner.post(`/api/databases/${d.id}/properties`, { name: 'ID', type: 'unique_id' })
    ).body;
    const a = (
      await owner.post(`/api/databases/${d.id}/rows`, {
        title: 'Erste',
        values: { [text.id]: 'Hallo' },
      })
    ).body;
    const b = (await owner.post(`/api/databases/${d.id}/rows`, { title: 'Zweite' })).body;
    await owner.patch(`/api/pages/${a.id}`, { icon: { type: 'emoji', value: '🚀' } });

    const res = await owner.post(`/api/databases/${d.id}/rows/${a.id}/duplicate`, {});
    expect(res.status).toBe(201);
    const copy = res.body;
    expect(copy.id).not.toBe(a.id);
    expect(copy.title).toBe('Erste');
    expect(copy.icon).toEqual({ type: 'emoji', value: '🚀' });
    expect(copy.values[text.id]).toBe('Hallo');
    expect(copy.values[uid.id]).not.toEqual(a.values[uid.id]);

    const order = await db.page.findMany({
      where: { databaseId: d.id, deletedAt: null, kind: 'DATABASE_ROW' },
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    expect(order.map((p) => p.id)).toEqual([a.id, copy.id, b.id]);
  });

  it('nur mit Bearbeitungsrecht', async () => {
    const d = (await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Aufgaben' })).body;
    const a = (await owner.post(`/api/databases/${d.id}/rows`, { title: 'X' })).body;
    const res = await outsider.post(`/api/databases/${d.id}/rows/${a.id}/duplicate`, {});
    expect(res.status).toBe(404);
  });
});
