import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type MoneyDto,
  type MoneyEntryDto,
  type MoneyImportDto,
  type MoneySummaryDto,
} from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/infra/prisma.service';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Geld: strikt persönlich, Umbuchungen, Wiederkehrendes ohne Doppelbuchung, Kontoauszug */
let app: NestFastifyApplication;
let owner: Client;
let other: Client;
let otherId: string;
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
  const m = await addMember(app, owner, ws, 'max@test.local');
  other = m.client;
  otherId = m.userId;
});
const at = (iso: string) =>
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(iso)) as unknown as { mockRestore(): void };

const TZ = 'tz=Europe/Berlin';
const get = async (c: Client, tz = TZ) =>
  (await c.get(`/api/workspaces/${ws}/money?${tz}`)).body as MoneyDto;
const entries = async (c: Client, from = '2025-01-01', to = '2026-12-31') =>
  (await c.get(`/api/workspaces/${ws}/money/entries?from=${from}&to=${to}`))
    .body as MoneyEntryDto[];
const add = async (c: Client, what: string, body: object, status = 201) => {
  const res = await c.post(`/api/workspaces/${ws}/money/${what}?${TZ}`, body);
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body?.id as string;
};
/** Richtet ein und liefert die IDs der Konten und einer Ausgaben-Kategorie */
async function setup(c: Client, locale = 'de') {
  const res = await c.post(`/api/workspaces/${ws}/money`, {
    currency: 'EUR',
    locale,
    accounts: [
      { name: 'Girokonto', kind: 'bank', balance: 10000 },
      { name: 'Sparschwein', kind: 'savings' },
    ],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(204);
  const d = await get(c);
  return { giro: d.accounts[0]!.id, spar: d.accounts[1]!.id, food: d.categories[0]!.id };
}
const balances = async (c: Client) => (await get(c)).accounts.map((a) => a.balance);

describe('Geld', () => {
  it('einrichten geht einmal und legt Kategorien in der eigenen Sprache an', async () => {
    expect(await get(owner)).toMatchObject({ ready: false, accounts: [], categories: [] });
    await add(owner, 'accounts', { name: 'x' }, 409);
    await setup(owner);
    const d = await get(owner);
    expect(d).toMatchObject({ ready: true, currency: 'EUR', budget: null });
    expect(d.accounts).toMatchObject([
      { name: 'Girokonto', balance: 10000, used: false },
      { name: 'Sparschwein', balance: 0 },
    ]);
    expect(d.categories[0]).toMatchObject({ name: 'Essen', kind: 'expense' });
    const again = await owner.post(`/api/workspaces/${ws}/money`, {
      currency: 'EUR',
      accounts: [{ name: 'x' }],
    });
    expect(again.status).toBe(409);
    expect((await get(owner)).accounts).toHaveLength(2);
    await setup(other, 'en');
    expect((await get(other)).categories[0]!.name).toBe('Food');
  });

  it('Buchungen und Umbuchungen ergeben die Stände, Zukünftiges zählt noch nicht', async () => {
    const { giro, spar, food } = await setup(owner);
    const today = (await get(owner)).today;
    const e = await add(owner, 'entries', {
      accountId: giro,
      categoryId: food,
      day: today,
      amount: -750,
      note: 'Döner Ali',
    });
    await add(owner, 'entries', { accountId: giro, toAccountId: spar, day: today, amount: -2000 });
    await add(owner, 'entries', { accountId: giro, day: '2199-01-01', amount: -5 });
    expect(await balances(owner)).toEqual([7250, 2000]);
    expect((await get(owner)).learned).toEqual({ 'döner ali': food });

    expect((await owner.patch(`/api/money/entries/${e}`, { amount: -1000 })).status).toBe(204);
    expect(await balances(owner)).toEqual([7000, 2000]);
    // Stand berichtigen lässt die Buchungen stehen
    await owner.patch(`/api/money/accounts/${giro}`, { balance: 5000 });
    expect(await balances(owner)).toEqual([5000, 2000]);
    expect((await owner.del(`/api/money/entries/${e}`)).status).toBe(204);
    expect(await balances(owner)).toEqual([6000, 2000]);

    // Konten mit Buchungen bleiben, leere gehen
    expect((await owner.del(`/api/money/accounts/${spar}`)).status).toBe(409);
    const empty = await add(owner, 'accounts', { name: 'Leer' });
    expect((await owner.del(`/api/money/accounts/${empty}`)).status).toBe(204);
    // Kategorie löschen lässt Buchungen stehen
    expect((await owner.del(`/api/money/categories/${food}`)).status).toBe(204);
    const sum = (await owner.get(`/api/workspaces/${ws}/money/summary?${TZ}`))
      .body as MoneySummaryDto;
    expect(sum).toEqual({ currency: 'EUR', spent: 0, budget: null });
  });

  it('Monatsbudget in der Zusammenfassung', async () => {
    const { giro, food } = await setup(owner);
    const today = (await get(owner)).today;
    await owner.patch(`/api/money/categories/${food}`, { budget: 5000 });
    await add(owner, 'entries', { accountId: giro, categoryId: food, day: today, amount: -1500 });
    await add(owner, 'entries', { accountId: giro, day: today, amount: -300 });
    const url = `/api/workspaces/${ws}/money/summary?${TZ}`;
    expect((await owner.get(url)).body).toMatchObject({
      spent: 1800,
      budget: { budget: 5000, spent: 1500, left: 3500 },
    });
    await owner.patch(`/api/workspaces/${ws}/money`, { budget: 10000 });
    expect((await owner.get(url)).body).toMatchObject({ budget: { spent: 1800, left: 8200 } });
  });

  it('prüft Eingaben', async () => {
    const { giro, spar, food } = await setup(owner);
    const base = { accountId: giro, day: '2026-12-01', amount: -100 };
    for (const b of [
      { amount: 1.5 },
      { amount: 0 },
      { amount: -1_000_000_001 },
      { day: '2026-02-30' },
      { toAccountId: giro },
      { toAccountId: spar, amount: 100 },
      { toAccountId: spar, categoryId: food },
      { fremd: 1 },
    ])
      await add(owner, 'entries', { ...base, ...b }, 422);
    const range = (q: string) => owner.get(`/api/workspaces/${ws}/money/entries?${q}`);
    expect((await range('from=2020-01-01&to=2026-01-01')).status).toBe(422);
    expect((await range('')).status).toBe(422);
  });

  it('Sparziele: Einzahlen, Konto als Stand, ein Konto nur für ein Ziel', async () => {
    const { giro, spar } = await setup(owner);
    const goal = await add(owner, 'goals', { name: 'Fahrrad', target: 30000, monthly: 2500 });
    const put = (amount: number) => owner.post(`/api/money/goals/${goal}/deposits`, { amount });
    await Promise.all([put(1000), put(2000), put(500)]);
    expect((await get(owner)).goals).toMatchObject([{ saved: 3500, target: 30000 }]);
    await put(-9999);
    expect((await get(owner)).goals[0]!.saved).toBe(0);
    await owner.patch(`/api/money/goals/${goal}`, { accountId: giro });
    expect((await get(owner)).goals[0]!.saved).toBe(10000);
    expect((await put(100)).status).toBe(404);
    await add(owner, 'goals', { name: 'Zwei', target: 100, accountId: giro }, 409);
    await add(owner, 'goals', { name: 'Zwei', target: 100, accountId: spar });
  });

  it('offene Beträge abhaken und wieder öffnen', async () => {
    await setup(owner);
    const d = await add(owner, 'debts', { person: 'Leo', amount: 500, day: '2026-12-01' });
    await owner.patch(`/api/money/debts/${d}`, { settled: true });
    expect((await get(owner)).debts).toMatchObject([{ person: 'Leo', settled: true }]);
    await owner.patch(`/api/money/debts/${d}`, { settled: false });
    expect((await get(owner)).debts).toMatchObject([{ settled: false }]);
  });
});

describe('Wiederkehrendes', () => {
  it('bucht fällige Termine genau einmal, auch bei gleichzeitigen Abrufen', async () => {
    const { giro } = await setup(owner);
    const { today } = await get(owner);
    await add(owner, 'recurring', {
      accountId: giro,
      name: 'Taschengeld',
      amount: 500,
      unit: 'week',
      startDay: today,
    });
    await Promise.all(Array.from({ length: 6 }, () => get(owner)));
    expect(await entries(owner, today, today)).toMatchObject([
      { amount: 500, note: 'Taschengeld', recurring: true, day: today },
    ]);
    expect(await balances(owner)).toEqual([10500, 0]);
    // Gelöscht bleibt gelöscht
    const [e] = await entries(owner, today, today);
    await owner.del(`/api/money/entries/${e!.id}`);
    await get(owner);
    expect(await entries(owner, today, today)).toEqual([]);
  });

  it('holt verpasste Monate nach, mit richtigem Monatsende', async () => {
    const { giro } = await setup(owner);
    const r = await add(owner, 'recurring', {
      accountId: giro,
      name: 'Musik',
      amount: -999,
      unit: 'month',
      startDay: '2025-10-31',
    });
    // So, als wäre die App seit Oktober nicht offen gewesen
    const db = app.get(PrismaService).client;
    await db.moneyRecurring.update({
      where: { id: r },
      data: { nextDay: new Date('2025-10-31'), endDay: new Date('2026-02-28') },
    });
    const d = await get(owner);
    expect((await entries(owner)).map((e) => e.day)).toEqual([
      '2026-02-28',
      '2026-01-31',
      '2025-12-31',
      '2025-11-30',
      '2025-10-31',
    ]);
    expect(d.recurring).toMatchObject([{ nextDay: null }]);
  });

  it('der Tag richtet sich nach der Zeitzone der Person', async () => {
    const { giro } = await setup(owner);
    const spy = at('2026-12-31T23:30:00Z');
    try {
      expect((await get(owner, 'tz=America/New_York')).today).toBe('2026-12-31');
      const db = app.get(PrismaService).client;
      const r = await add(owner, 'recurring', {
        accountId: giro,
        name: 'Neujahr',
        amount: -100,
        unit: 'year',
        startDay: '2027-01-01',
      });
      await get(owner, 'tz=America/New_York');
      expect(await db.moneyEntry.count({ where: { recurringId: r } })).toBe(0);
      expect((await get(owner)).recurring[0]!.nextDay).toBe('2028-01-01');
      expect(await db.moneyEntry.count({ where: { recurringId: r } })).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('ein früher Beginn gibt nur den Rhythmus vor; Pause und Änderung buchen nichts doppelt', async () => {
    const { giro } = await setup(owner);
    const { today } = await get(owner);
    const r = await add(owner, 'recurring', {
      accountId: giro,
      name: 'Abo',
      amount: -500,
      unit: 'month',
      startDay: `2020-01-${today.slice(8)}`,
    });
    await get(owner);
    expect(await entries(owner, '2025-01-01', today)).toHaveLength(1);
    // Neuer Rhythmus mit Termin heute: heute ist schon gebucht
    await owner.patch(`/api/money/recurring/${r}`, { unit: 'week', startDay: today });
    const next = (await get(owner)).recurring[0]!.nextDay!;
    expect(next > today).toBe(true);
    await owner.patch(`/api/money/recurring/${r}`, { active: false });
    await owner.patch(`/api/money/recurring/${r}`, { active: true, amount: -600 });
    expect((await get(owner)).recurring[0]).toMatchObject({ nextDay: next, amount: -600 });
    expect(await entries(owner, '2025-01-01', today)).toHaveLength(1);
    // Löschen lässt Gebuchtes stehen
    expect((await owner.del(`/api/money/recurring/${r}`)).status).toBe(204);
    expect(await entries(owner, today, today)).toMatchObject([{ recurring: false }]);
  });
});

describe('Kontoauszug', () => {
  it('erkennt Dubletten und Handeinträge, speichert nichts doppelt, gibt alles aus', async () => {
    const { giro, food } = await setup(owner);
    await add(owner, 'entries', {
      accountId: giro,
      day: '2026-12-02',
      amount: -750,
      note: 'Döner',
    });
    const rows = [
      { key: 'a', day: '2026-12-03', amount: -750, note: 'Ali Imbiss' },
      { key: 'b', day: '2026-12-03', amount: -750, note: 'Ali Imbiss' },
      { key: 'c', day: '2026-12-04', amount: 2000, note: '=1+1', categoryId: null },
    ];
    const send = async (body: object) => {
      const res = await owner.post(`/api/workspaces/${ws}/money/import`, {
        accountId: giro,
        rows,
        ...body,
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return res.body as MoneyImportDto;
    };
    expect(await send({ dryRun: true })).toEqual({ states: ['similar', 'new', 'new'], created: 0 });
    expect(await entries(owner)).toHaveLength(1);
    const chosen = [{ ...rows[1], categoryId: food }, rows[2]];
    expect((await send({ rows: chosen })).created).toBe(2);
    expect(await send({})).toEqual({ states: ['similar', 'duplicate', 'duplicate'], created: 1 });
    expect((await send({})).created).toBe(0);
    expect((await get(owner)).learned).toEqual({ 'ali imbiss': food });

    const csv = await owner.get(`/api/workspaces/${ws}/money/export`);
    expect(csv.status).toBe(200);
    const text = String(csv.body);
    expect(text).toContain('2026-12-02;"-7,50";EUR;Döner;;Girokonto;');
    expect(text).toContain(`2026-12-04;"20,00";EUR;'=1+1;;Girokonto;`);
  });
});

describe('Rechte', () => {
  it('niemand sonst sieht oder ändert etwas, auch nicht der Owner', async () => {
    const mine = await setup(owner);
    const { giro, food } = await setup(other);
    const e = await add(other, 'entries', { accountId: giro, day: '2026-12-01', amount: -1 });
    const r = await add(other, 'recurring', {
      accountId: giro,
      name: 'Abo',
      amount: -1,
      unit: 'month',
      startDay: '2030-01-01',
    });
    const g = await add(other, 'goals', { name: 'Ziel', target: 100 });
    const d = await add(other, 'debts', { person: 'Leo', amount: 5, day: '2026-12-01' });
    const paths = [
      [`accounts/${giro}`, { name: 'x' }],
      [`categories/${food}`, { name: 'x' }],
      [`entries/${e}`, { note: 'x' }],
      [`recurring/${r}`, { name: 'x' }],
      [`goals/${g}`, { name: 'x' }],
      [`debts/${d}`, { note: 'x' }],
    ] as const;
    for (const [path, body] of paths) {
      expect((await owner.patch(`/api/money/${path}`, body)).status, path).toBe(404);
      expect((await owner.del(`/api/money/${path}`)).status, path).toBe(404);
    }
    expect((await owner.post(`/api/money/goals/${g}/deposits`, { amount: 5 })).status).toBe(404);
    // Fremde Konten und Kategorien in eigenen Einträgen
    const base = { accountId: mine.giro, day: '2026-12-01', amount: -1 };
    for (const b of [{ accountId: giro }, { toAccountId: giro }, { categoryId: food }])
      await add(owner, 'entries', { ...base, ...b }, 404);
    await add(owner, 'goals', { name: 'x', target: 1, accountId: giro }, 404);
    const own = await add(owner, 'entries', base);
    expect((await owner.patch(`/api/money/entries/${own}`, { accountId: giro })).status).toBe(404);
    const rows = [{ key: 'a', day: '2026-12-01', amount: -1, note: '' }];
    await add(owner, 'import', { accountId: giro, rows }, 404);

    expect(await entries(owner)).toHaveLength(1);
    expect(await entries(other)).toMatchObject([{ id: e, note: '' }]);
    expect(await get(owner)).toMatchObject({ recurring: [], goals: [], debts: [] });
    const none = '00000000-0000-4000-8000-000000000000';
    for (const p of ['', '/summary', '/entries?from=2026-01-01&to=2026-02-01', '/export'])
      expect((await owner.get(`/api/workspaces/${none}/money${p}`)).status).toBe(404);
  });

  it('Gäste kommen nicht hinein', async () => {
    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'P', scope: 'TEAM' }))
      .body;
    const link = (await owner.post(`/api/pages/${page.id}/share-links`, { level: 'full' })).body;
    const guest = new Client(app);
    const token = link.url.split('/share/')[1]!;
    expect((await guest.post(`/api/share/${token}/join`, { name: 'Gast' })).status).toBe(200);
    for (const p of ['', '/summary', '/export'])
      expect([401, 403, 404]).toContain(
        (await guest.get(`/api/workspaces/${ws}/money${p}`)).status,
      );
    const res = await guest.post(`/api/workspaces/${ws}/money`, {
      currency: 'EUR',
      accounts: [{ name: 'x' }],
    });
    expect([401, 403, 404]).toContain(res.status);
  });

  it('Konto löschen entfernt alles', async () => {
    const { giro, food } = await setup(other);
    const day = '2026-12-01';
    await add(other, 'entries', { accountId: giro, categoryId: food, day, amount: -1 });
    await add(other, 'recurring', {
      accountId: giro,
      name: 'Abo',
      amount: -1,
      unit: 'month',
      startDay: day,
    });
    await add(other, 'goals', { name: 'Ziel', target: 100, accountId: giro });
    await add(other, 'debts', { person: 'Leo', amount: 5, day });
    expect((await owner.del(`/api/admin/users/${otherId}`)).status).toBe(204);
    const db = app.get(PrismaService).client;
    const where = { where: { userId: otherId } };
    expect(
      await Promise.all([
        db.moneyProfile.count(where),
        db.moneyAccount.count(where),
        db.moneyCategory.count(where),
        db.moneyEntry.count(where),
        db.moneyRecurring.count(where),
        db.moneyGoal.count(where),
        db.moneyDebt.count(where),
      ]),
    ).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});
