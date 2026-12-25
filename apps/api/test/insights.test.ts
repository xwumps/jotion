import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import type { InsightsDto, ReviewDto } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, createTestApp, resetState, setupOwner, type Client } from './helpers';

/** Rückblick: Zahlen aus vorhandenen Daten, nur für die eigene Person; Fokus-Minuten am Server */
let app: NestFastifyApplication;
let db: PrismaClient;
let owner: Client;
let ownerId: string;
let other: Client;
let ws: string;

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});
afterAll(async () => app?.close());
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ownerId = o.userId;
  ws = o.workspaceId;
  other = (await addMember(app, owner, ws, 'max@test.local')).client;
});

const today = () => new Date().toISOString().slice(0, 10);
const get = async (c: Client, tz = 'UTC') =>
  (await c.get(`/api/insights?tz=${encodeURIComponent(tz)}`)).body as InsightsDto;
const page = async (c: Client, title: string, scope = 'PRIVATE') =>
  (await c.post(`/api/workspaces/${ws}/pages`, { title, scope })).body.id as string;
const day = async (c: Client) => (await get(c)).days.find((d) => d.day === today());

describe('Rückblick', () => {
  it('zählt Seiten, Gewohnheiten, Aufgaben, Karten und Fokus je Tag', async () => {
    const before = (await day(owner)) ?? { pages: 0, created: 0 };
    const id = await page(owner, 'Physik');
    await owner.patch(`/api/pages/${id}`, { title: 'Physik 1' });
    const habit = (await owner.post(`/api/workspaces/${ws}/habits`, { name: 'Lesen' })).body.id;
    await owner.put(`/api/habits/${habit}/checks/${today()}`, { done: true });
    await db.cardReview.create({
      data: { userId: ownerId, workspaceId: ws, pageId: id, blockId: 'a', rating: 3 },
    });
    await owner.post('/api/focus-sessions', {
      sessions: [{ key: 's:1', day: today(), endedAt: new Date().toISOString(), minutes: 25 }],
    });
    const table = (await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Aufgaben' })).body;
    const done = (
      await owner.post(`/api/databases/${table.id}/properties`, {
        name: 'Erledigt',
        type: 'checkbox',
      })
    ).body;
    const row = (await owner.post(`/api/databases/${table.id}/rows`, { title: 'A' })).body;
    expect(await day(owner)).toMatchObject({ tasks: 0 });
    await owner.patch(`/api/databases/${table.id}/rows/${row.id}/properties`, {
      values: { [done.id]: true },
    });

    const now = (await day(owner))!;
    expect(now).toMatchObject({ cards: 1, focus: 25, habits: 1, tasks: 1 });
    expect(now.created).toBe(before.created + 1);
    // Seite, Datenbank und Zeile; mehrfaches Ändern zählt am Tag einmal
    expect(now.pages).toBe(before.pages + 3);
    const all = await get(owner);
    expect(all.hours.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1);
    expect(all.today).toBe(today());
  });

  it('rechnet Tage und Stunden in der Zeitzone', async () => {
    await db.pageEdit.deleteMany();
    await db.pageEdit.create({
      data: {
        userId: ownerId,
        pageId: '00000000-0000-4000-8000-000000000001',
        hour: new Date('2026-01-10T23:00:00Z'),
      },
    });
    const pagesOn = async (tz: string) =>
      (await get(owner, tz)).days.filter((d) => d.pages).map((d) => d.day);
    expect(await pagesOn('UTC')).toEqual(['2026-01-10']);
    expect(await pagesOn('Europe/Berlin')).toEqual(['2026-01-11']);
    expect(await pagesOn('unsinn')).toEqual(['2026-01-10']);
    // 23 Uhr UTC ist in Karatschi 4 Uhr morgens
    expect((await get(owner, 'UTC')).early).toBe(0);
    expect((await get(owner, 'Asia/Karachi')).early).toBe(1);
  });

  it('zeigt niemandem fremde Zahlen oder gesperrte Titel', async () => {
    const secret = await page(owner, 'Geheim');
    const team = await page(owner, 'Team', 'TEAM');
    await owner.get(`/api/pages/${secret}`);
    await other.get(`/api/pages/${team}`);
    await other.get(`/api/pages/${team}`);
    await other.patch(`/api/pages/${team}`, { title: 'Team 2' });
    const review = async () =>
      (await other.get(`/api/insights/review?period=week&day=${today()}&tz=UTC`)).body as ReviewDto;
    expect((await get(other)).topPages[0]).toMatchObject({ id: team, count: 2, title: 'Team 2' });
    expect((await review()).worked[0]).toMatchObject({ id: team, title: 'Team 2' });
    // Zugriff entzogen: Der Titel verschwindet aus dem Rückblick
    const res = await owner.put(`/api/pages/${team}/permissions`, { userId: null, level: 'none' });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const mine = JSON.stringify([await get(other), await review()]);
    expect(mine).not.toContain('Team 2');
    expect(mine).not.toContain('Geheim');
  });

  it('Rückblick als private Seite, je Zeitraum nur einmal', async () => {
    const id = await page(owner, 'Biologie [Zelle]');
    const make = (body: object) =>
      owner.post(`/api/workspaces/${ws}/insights/review`, { day: today(), tz: 'UTC', ...body });
    const first = await make({ period: 'week' });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.created).toBe(true);
    expect((await make({ period: 'week' })).body).toEqual({ ...first.body, created: false });
    const month = await make({ period: 'month' });
    expect(month.body.pageId).not.toBe(first.body.pageId);

    const made = (await owner.get(`/api/pages/${first.body.pageId}`)).body;
    expect(made).toMatchObject({ scope: 'PRIVATE' });
    expect(made.title).toMatch(/^Wochenrückblick KW \d+\/\d{4}$/);
    const refs = await db.block.findMany({ where: { pageId: first.body.pageId } });
    expect(refs.some((b) => b.type === 'table')).toBe(true);
    expect(JSON.stringify(refs)).toContain('Seiten bearbeitet');
    expect(
      await db.blockReference.count({ where: { pageId: first.body.pageId, targetId: id } }),
    ).toBeGreaterThan(0);
    expect((await other.get(`/api/pages/${first.body.pageId}`)).status).toBe(404);

    expect((await make({ period: 'week', day: '2099-01-01' })).status).toBe(422);
    expect((await make({ period: 'jahr' })).status).toBe(422);
    const none = '00000000-0000-4000-8000-000000000000';
    const res = await owner.post(`/api/workspaces/${none}/insights/review`, {
      period: 'week',
      day: today(),
    });
    expect(res.status).toBe(404);
  });

  it('Stufen lassen sich abschalten', async () => {
    expect((await get(owner)).showLevels).toBe(true);
    expect((await owner.patch('/api/insights', { showLevels: false })).status).toBe(204);
    expect((await get(owner)).showLevels).toBe(false);
    expect((await get(other)).showLevels).toBe(true);
  });
});

describe('Fokus-Minuten', () => {
  const session = (key: string, minutes = 25, d = today()) => ({
    key,
    day: d,
    endedAt: null,
    minutes,
  });
  it('doppelt gesendet zählt einmal, jede Person für sich', async () => {
    const send = (c: Client, sessions: object[]) => c.post('/api/focus-sessions', { sessions });
    await send(owner, [session('s:1'), session('d:a')]);
    expect((await send(owner, [session('s:1'), session('s:2', 45)])).body).toEqual({
      [today()]: 95,
    });
    expect((await send(other, [session('s:1', 10)])).body).toEqual({ [today()]: 10 });
    expect((await owner.get('/api/focus-sessions')).body).toEqual({ [today()]: 95 });
    expect((await send(owner, [session('s:3', 0)])).status).toBe(422);
    expect((await send(owner, [session('s:3', 5, '2099-01-01')])).body).toEqual({ [today()]: 95 });
  });
});
