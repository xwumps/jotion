import { describe, expect, it } from 'vitest';
import {
  budgetStatus,
  goalReached,
  moneyMonth,
  moneyYear,
  nextRecurring,
  recurringDay,
  recurringTotals,
  type MoneyEntryDto,
  type MoneyRecurringDto,
} from './contracts-money';

const rule = (startDay: string, unit: MoneyRecurringDto['unit'], every = 1, endDay = null) => ({
  startDay,
  unit,
  every,
  endDay: endDay as string | null,
});
const run = (r: ReturnType<typeof rule>, n: number) =>
  Array.from({ length: n }, (_, i) => recurringDay(r, i));

describe('Wiederkehrendes', () => {
  it('Monatsende wandert nicht', () => {
    expect(run(rule('2026-01-31', 'month'), 5)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
    // 2028 ist ein Schaltjahr
    expect(run(rule('2027-11-30', 'month'), 5)).toEqual([
      '2027-11-30',
      '2027-12-30',
      '2028-01-30',
      '2028-02-29',
      '2028-03-30',
    ]);
  });
  it('29. Februar jährlich', () => {
    expect(run(rule('2024-02-29', 'year'), 5)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);
  });
  it('alle zwei Wochen, auch über die Zeitumstellung und den Jahreswechsel', () => {
    expect(run(rule('2026-10-16', 'week', 2), 3)).toEqual([
      '2026-10-16',
      '2026-10-30',
      '2026-11-13',
    ]);
    expect(nextRecurring(rule('2026-12-25', 'week'), '2026-12-26')).toBe('2027-01-01');
  });
  it('nächster Termin ab einem Tag', () => {
    const r = rule('2026-01-31', 'month');
    expect(nextRecurring(r, '2025-06-01')).toBe('2026-01-31');
    expect(nextRecurring(r, '2026-02-28')).toBe('2026-02-28');
    expect(nextRecurring(r, '2026-03-01')).toBe('2026-03-31');
    expect(nextRecurring(rule('2024-02-29', 'year'), '2025-03-01')).toBe('2026-02-28');
    expect(nextRecurring({ ...r, endDay: '2026-03-30' }, '2026-03-01')).toBeNull();
    // Für jeden Tag gilt: der Termin davor liegt vor dem Tag, der gefundene nicht
    for (const x of [r, rule('2020-05-31', 'month', 3), rule('2020-02-29', 'year', 2)]) {
      const all = run(x, 200);
      for (let i = 1; i < 700; i += 13) {
        const from = recurringDay(rule('2026-01-01', 'week'), 0).slice(0, 8) + '01';
        const day = new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10);
        expect(nextRecurring(x, day)).toBe(all.find((d) => d >= day));
      }
    }
  });
  it('Summen je Monat und Jahr', () => {
    const base = { every: 1, nextDay: '2027-01-01', active: true };
    expect(
      recurringTotals([
        { ...base, amount: -999, unit: 'month' },
        { ...base, amount: -6000, unit: 'year' },
        { ...base, amount: 500, unit: 'week' },
        { ...base, amount: 9000, unit: 'month', every: 3 },
        { ...base, amount: -5000, unit: 'month', active: false },
      ]),
    ).toEqual({
      year: { expense: 11988 + 6000, income: 26000 + 36000 },
      month: { expense: 1499, income: 5167 },
    });
  });
});

let n = 0;
const entry = (day: string, amount: number, categoryId: string | null = null, extra = {}) =>
  ({
    id: String(n++),
    accountId: 'a',
    toAccountId: null,
    categoryId,
    day,
    amount,
    note: '',
    recurring: false,
    ...extra,
  }) satisfies MoneyEntryDto;
const categories = [
  { id: 'food', kind: 'expense' as const, budget: 10000 },
  { id: 'fun', kind: 'expense' as const, budget: null },
  { id: 'job', kind: 'income' as const, budget: null },
];

describe('Auswertung', () => {
  const entries = [
    entry('2026-11-05', -2000, 'food'),
    entry('2026-11-28', -7000, 'fun'),
    entry('2026-12-01', 40000, 'job'),
    entry('2026-12-02', -3000, 'food'),
    entry('2026-12-10', 500, 'food'), // Erstattung
    entry('2026-12-11', -1500, 'weg'), // gelöschte Kategorie
    entry('2026-12-12', -9000, null, { toAccountId: 'b' }), // Umbuchung
    entry('2026-12-31', -100, 'fun'),
  ];
  it('Monat mit Vergleich bis zum selben Tag, Verlauf und Budget', () => {
    const m = moneyMonth(entries, { categories, budget: null }, '2026-12', '2026-12-12');
    expect(m).toMatchObject({
      expense: 4100,
      income: 40000,
      before: 2000,
      previous: { expense: 9000, income: 0 },
      categories: [
        { id: 'food', expense: 2500, before: 2000 },
        { id: null, expense: 1500, before: 0 },
        { id: 'fun', expense: 100, before: 0 },
      ],
      // 7500 übrig, 20 Tage bis Monatsende
      budget: { budget: 10000, spent: 2500, left: 7500, perDay: 375 },
    });
    expect(m.curve).toHaveLength(12);
    expect(m.curve[1]).toBe(3000);
    expect(m.curve.at(-1)).toBe(4000);
    expect(m.previousCurve).toHaveLength(30);
    expect(m.largest.map((e) => e.amount)).toEqual([-3000, -1500, -100]);
  });
  it('Budget für alles und vergangene Monate', () => {
    const m = moneyMonth(entries, { categories, budget: 5000 }, '2026-11', '2026-12-12');
    expect(m.before).toBe(0);
    expect(m.budget).toEqual({ budget: 5000, spent: 9000, left: -4000, perDay: null });
    expect(m.curve.at(-1)).toBe(9000);
  });
  it('Rest je Tag am letzten Tag und nach dem Überziehen', () => {
    expect(budgetStatus(1000, 400, '2028-02', '2028-02-29').perDay).toBe(600);
    expect(budgetStatus(1000, 1400, '2028-02', '2028-02-28').perDay).toBe(0);
  });
  it('Jahr', () => {
    const y = moneyYear(entries, categories, '2026');
    expect(y).toMatchObject({ income: 40000, expense: 13100 });
    expect(y.months[10]).toEqual({ month: '2026-11', expense: 9000, income: 0 });
    expect(y.categories[0]).toEqual({ id: 'fun', expense: 7100 });
  });
  it('Sparziel', () => {
    const goal = { target: 30000, saved: 10000, monthly: 6000 };
    expect(goalReached(goal, '2026-10-31')).toBe('2027-02-28');
    expect(goalReached({ ...goal, monthly: null }, '2026-10-31')).toBeNull();
    expect(goalReached({ ...goal, saved: 30000 }, '2026-10-31')).toBe('2026-10-31');
  });
});
