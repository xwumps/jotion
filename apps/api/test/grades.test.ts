import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FakeUntis } from '@jotion/integrations/testing';
import type { GradesDto } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, createTestApp, resetState, setupOwner, type Client } from './helpers';

/** Noten: Fächer und Noten nur für die eigene Person, gemeinsame Zeilen mit dem Bereich Schule */
const LOGIN_URL = 'https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium';

let app: NestFastifyApplication;
let untis: FakeUntis;
let owner: Client;
let other: Client;
let ws: string;

beforeAll(async () => {
  untis = new FakeUntis();
  await untis.start();
  process.env.JOTION_SSRF_ALLOWLIST = '127.0.0.1';
  process.env.JOTION_INTEGRATION_ENDPOINTS = JSON.stringify(untis.endpoints);
  ({ app } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
  await untis?.stop();
  delete process.env.JOTION_INTEGRATION_ENDPOINTS;
});
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  other = (await addMember(app, owner, ws, 'max@test.local')).client;
});

const get = async (c: Client) => (await c.get(`/api/workspaces/${ws}/grades`)).body as GradesDto;
const subject = async (c: Client, body: object = {}) => {
  const res = await c.post(`/api/workspaces/${ws}/grade-subjects`, { name: 'Mathematik', ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};
const grade = async (c: Client, s: string, body: object = {}) => {
  const res = await c.post(`/api/grade-subjects/${s}/grades`, {
    day: '2026-12-01',
    value: 2,
    scale: '1-6',
    ...body,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as string;
};

describe('Noten', () => {
  it('Fächer und Noten anlegen, ändern und löschen', async () => {
    const weights = { written: 60, oral: 40, other: 0 };
    const s = await subject(owner, { color: 'blue', weights, target: 2 });
    const a = await grade(owner, s, { kind: 'oral', weight: 2, note: 'Tafel' });
    const b = await grade(owner, s, { day: '2026-11-01', value: 3.3 });
    expect(await get(owner)).toMatchObject({
      scale: '1-6',
      abi: null,
      subjects: [{ id: s, name: 'Mathematik', color: 'blue', weights, target: 2, counts: true }],
      grades: [
        { id: b, day: '2026-11-01', value: 3.3, kind: 'written', weight: 1, school: false },
        { id: a, day: '2026-12-01', kind: 'oral', weight: 2, note: 'Tafel' },
      ],
      school: { missing: 0, shared: false },
    });
    await owner.patch(`/api/grade-subjects/${s}`, { name: 'Mathe', weights: null, counts: false });
    await owner.patch(`/api/grade-subjects/${s}/grades/${a}`, { value: 1, scale: '1-6' });
    expect((await owner.del(`/api/grade-subjects/${s}/grades/${b}`)).status).toBe(204);
    expect(await get(owner)).toMatchObject({
      subjects: [{ name: 'Mathe', weights: null, counts: false, target: 2 }],
      grades: [{ id: a, value: 1, note: 'Tafel' }],
    });
    expect((await owner.del(`/api/grade-subjects/${s}`)).status).toBe(204);
    expect(await get(owner)).toMatchObject({ subjects: [], grades: [] });
  });

  it('Notensystem wechseln: Ziele rechnen um, Noten behalten ihr System', async () => {
    const s = await subject(owner, { target: 2 });
    await grade(owner, s);
    expect((await owner.patch(`/api/workspaces/${ws}/grades`, { scale: '0-15' })).status).toBe(204);
    expect(await get(owner)).toMatchObject({
      scale: '0-15',
      subjects: [{ target: 11 }],
      grades: [{ value: 2, scale: '1-6' }],
    });
  });

  it('Abi-Rechner speichern', async () => {
    const abi = {
      start: '2026/27',
      courses: [
        {
          subjectId: null,
          name: 'Deutsch',
          advanced: true,
          points: [10, null, null, null],
          used: [true, true, true, true],
        },
      ],
      exams: Array.from({ length: 5 }, () => ({ name: '', points: null })),
    };
    const save = (body: object) => owner.patch(`/api/workspaces/${ws}/grades`, body);
    expect((await save({ abi })).status).toBe(204);
    expect(await get(owner)).toMatchObject({ abi, scale: '1-6' });
    expect((await save({ abi: { ...abi, exams: [] } })).status).toBe(422);
    expect((await get(other)).abi).toBeNull();
  });

  it('niemand sonst sieht oder ändert etwas, auch nicht der Owner', async () => {
    const s = await subject(other, { name: 'Geheim' });
    const g = await grade(other, s);
    const mine = await subject(owner);
    expect(await get(owner)).toMatchObject({ subjects: [{ id: mine }], grades: [] });
    const own = await grade(owner, mine);
    const calls = [
      owner.patch(`/api/grade-subjects/${s}`, { name: 'x' }),
      owner.del(`/api/grade-subjects/${s}`),
      owner.post(`/api/grade-subjects/${s}/grades`, { day: '2026-12-01', value: 1, scale: '1-6' }),
      owner.patch(`/api/grade-subjects/${s}/grades/${g}`, { note: 'x' }),
      owner.del(`/api/grade-subjects/${s}/grades/${g}`),
      // Fremde Note über das eigene Fach
      owner.patch(`/api/grade-subjects/${mine}/grades/${g}`, { note: 'x' }),
      owner.del(`/api/grade-subjects/${mine}/grades/${g}`),
      other.del(`/api/grade-subjects/${s}/grades/${own}`),
    ];
    for (const r of await Promise.all(calls)) expect(r.status).toBe(404);
    expect((await get(other)).grades).toMatchObject([{ id: g, note: '' }]);
  });

  it('prüft Eingaben und Mitgliedschaft', async () => {
    const s = await subject(owner);
    const bad = (body: object) =>
      owner.post(`/api/grade-subjects/${s}/grades`, {
        day: '2026-12-01',
        value: 2,
        scale: '1-6',
        ...body,
      });
    for (const b of [{ value: 7 }, { day: '2026-02-30' }, { kind: 'x' }, { weight: -1 }])
      expect((await bad(b)).status).toBe(422);
    const none = '00000000-0000-4000-8000-000000000000';
    expect((await owner.get(`/api/workspaces/${none}/grades`)).status).toBe(404);
    expect((await owner.post(`/api/workspaces/${none}/grade-subjects/import`)).status).toBe(404);
  });
});

describe('Noten und Bereich Schule', () => {
  async function school(scope: 'PRIVATE' | 'TEAM') {
    untis.reset();
    untis.subjects = [
      { id: 1, name: 'M', longName: 'Mathematik 11.5' },
      { id: 2, name: 'MI', longName: 'Mittagessen' },
    ];
    const date = Number(
      new Date(Date.now() + 86_400_000).toISOString().slice(0, 10).replace(/-/g, ''),
    );
    untis.periods = [1, 2].map((id) => ({
      id,
      date,
      startTime: 700 + id * 100,
      endTime: 745 + id * 100,
      su: [{ id }],
      te: [],
      ro: [],
    }));
    const conn = await owner.post(`/api/workspaces/${ws}/integrations`, {
      type: 'webuntis',
      name: 'Schule',
      config: { loginUrl: LOGIN_URL, username: 'alex' },
      secrets: { password: 'geheim' },
    });
    expect(conn.status, JSON.stringify(conn.body)).toBe(201);
    const res = await owner.post(`/api/workspaces/${ws}/integrations/${conn.body.id}/school`, {
      scope,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as { areaId: string; pageId: string; databases: Record<string, string> };
  }
  const rows = async (db: string) =>
    (await owner.post(`/api/databases/${db}/query`, { sorts: [], filter: null })).body.rows as {
      id: string;
      title: string;
      values: Record<string, unknown>;
    }[];

  it('übernimmt Fächer; Noten stehen nur einmal, in der Datenbank der Schule', async () => {
    const { areaId, databases } = await school('PRIVATE');
    expect((await get(owner)).school).toEqual({ missing: 1, shared: false });
    // Der Bereich gehört dem Owner: andere bekommen keine Fächer daraus
    expect((await get(other)).school.missing).toBe(0);
    const imported = await owner.post(`/api/workspaces/${ws}/grade-subjects/import`);
    expect(imported.body).toEqual({ created: 1 });
    expect((await owner.post(`/api/workspaces/${ws}/grade-subjects/import`)).body.created).toBe(0);
    const [s] = (await get(owner)).subjects;
    expect(s).toMatchObject({ name: 'Mathematik', color: 'blue' });

    const id = await grade(owner, s!.id, { value: 1.7, kind: 'oral', note: 'Vortrag' });
    expect(await rows(databases.grades!)).toMatchObject([{ id, title: 'Vortrag' }]);
    expect((await owner.get(`/api/school-areas/${areaId}/grades`)).body.average).toBe(1.7);
    expect((await get(owner)).grades).toMatchObject([
      { id, value: 1.7, kind: 'oral', weight: 1, day: '2026-12-01', school: true },
    ]);
    await owner.patch(`/api/grade-subjects/${s!.id}/grades/${id}`, {
      value: 12,
      scale: '0-15',
      kind: 'written',
      day: '2026-12-02',
    });
    expect((await get(owner)).grades).toMatchObject([
      { value: 1.7, kind: 'written', day: '2026-12-02', note: 'Vortrag' },
    ]);
    expect((await owner.del(`/api/grade-subjects/${s!.id}/grades/${id}`)).status).toBe(204);
    expect(await rows(databases.grades!)).toEqual([]);

    // Fach entfernen lässt die Schule unberührt
    await grade(owner, s!.id);
    await owner.del(`/api/grade-subjects/${s!.id}`);
    expect(await rows(databases.grades!)).toHaveLength(1);
  });

  it('sehen andere den Bereich, bleiben neue Noten im Notenmanager', async () => {
    const { databases } = await school('TEAM');
    await owner.post(`/api/workspaces/${ws}/grade-subjects/import`);
    const data = await get(owner);
    expect(data.school.shared).toBe(true);
    await grade(owner, data.subjects[0]!.id);
    expect(await rows(databases.grades!)).toEqual([]);
    expect((await get(owner)).grades).toMatchObject([{ school: false }]);
  });
});
