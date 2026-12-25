import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { HabitDto } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, createTestApp, resetState, setupOwner, type Client } from './helpers';

/** Gewohnheiten: anlegen, abhaken, ordnen; immer nur für die eigene Person */
let app: NestFastifyApplication;
let owner: Client;
let other: Client;
let ws: string;

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(async () => app?.close());
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  other = (await addMember(app, owner, ws, 'max@test.local')).client;
});

const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const list = async (c: Client) =>
  (await c.get(`/api/workspaces/${ws}/habits?tz=UTC`)).body as HabitDto[];
const add = async (c: Client, body: object) => {
  const res = await c.post(`/api/workspaces/${ws}/habits`, body);
  expect(res.status).toBe(201);
  return res.body as HabitDto;
};

describe('Gewohnheiten', () => {
  it('anlegen, abhaken (auch doppelt), Haken entfernen', async () => {
    const h = await add(owner, { name: 'Lesen', weekdays: [1, 2, 3], color: 'blue' });
    for (const d of [day(), day(), day(-1)])
      expect((await owner.put(`/api/habits/${h.id}/checks/${d}`, { done: true })).status).toBe(204);
    expect(await list(owner)).toMatchObject([
      { name: 'Lesen', color: 'blue', weekdays: [1, 2, 3], checks: [day(-1), day()] },
    ]);
    await owner.put(`/api/habits/${h.id}/checks/${day()}`, { done: false });
    expect((await list(owner))[0]!.checks).toEqual([day(-1)]);
  });

  it('ändern, ordnen, archivieren und löschen', async () => {
    const a = await add(owner, { name: 'A' });
    const b = await add(owner, { name: 'B' });
    await owner.put(`/api/workspaces/${ws}/habits/order`, { ids: [b.id, a.id] });
    await owner.patch(`/api/habits/${a.id}`, {
      name: 'Sport',
      icon: { type: 'emoji', value: '🏃' },
      archived: true,
    });
    expect(await list(owner)).toMatchObject([
      { name: 'B', archived: false },
      { name: 'Sport', archived: true, icon: { value: '🏃' } },
    ]);
    expect((await owner.del(`/api/habits/${a.id}`)).status).toBe(204);
    expect(await list(owner)).toHaveLength(1);
  });

  it('andere sehen und ändern nichts, auch nicht im selben Workspace', async () => {
    const h = await add(other, { name: 'Geheim' });
    expect(await list(owner)).toEqual([]);
    expect((await owner.patch(`/api/habits/${h.id}`, { name: 'x' })).status).toBe(404);
    expect((await owner.del(`/api/habits/${h.id}`)).status).toBe(404);
    expect((await owner.put(`/api/habits/${h.id}/checks/${day()}`, { done: true })).status).toBe(
      404,
    );
    await owner.put(`/api/workspaces/${ws}/habits/order`, { ids: [h.id] });
    expect(await list(other)).toMatchObject([{ name: 'Geheim', checks: [] }]);
  });

  it('prüft Eingaben und Mitgliedschaft', async () => {
    const h = await add(owner, { name: 'A' });
    const bad = (body: object) => owner.post(`/api/workspaces/${ws}/habits`, body);
    expect((await bad({ name: ' ' })).status).toBe(422);
    expect((await bad({ name: 'A', weekdays: [] })).status).toBe(422);
    expect((await bad({ name: 'A', weekdays: [8] })).status).toBe(422);
    for (const d of ['2026-02-30', 'heute', day(3)])
      expect((await owner.put(`/api/habits/${h.id}/checks/${d}`, { done: true })).status).toBe(422);
    const none = '00000000-0000-4000-8000-000000000000';
    expect((await owner.get(`/api/workspaces/${none}/habits`)).status).toBe(404);
  });
});
