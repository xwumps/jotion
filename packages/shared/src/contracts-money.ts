/**
 * Geld: persönliches Haushaltsbuch. Alle Beträge sind ganze Cent, Ausgaben negativ. Rechnungen als
 * reine Funktionen, damit API, Web und Tests dasselbe Ergebnis haben.
 */
import { z } from 'zod';
import { pageIconSchema, type PageIcon } from './contracts';
import { plusMonths } from './quick-task';

/** Nur Währungen mit zwei Nachkommastellen, damit Cent immer stimmt */
export const MONEY_CURRENCIES = [
  'EUR',
  'CHF',
  'USD',
  'GBP',
  'PLN',
  'CZK',
  'DKK',
  'SEK',
  'NOK',
  'TRY',
] as const;
export type MoneyCurrency = (typeof MONEY_CURRENCIES)[number];
export const MONEY_ACCOUNT_KINDS = ['cash', 'bank', 'savings'] as const;
export type MoneyAccountKind = (typeof MONEY_ACCOUNT_KINDS)[number];
export const MONEY_COLORS = [
  'green',
  'blue',
  'purple',
  'pink',
  'red',
  'orange',
  'yellow',
  'brown',
  'gray',
] as const;
export type MoneyColor = (typeof MONEY_COLORS)[number];
export const MONEY_KINDS = ['expense', 'income'] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number];
export const MONEY_UNITS = ['week', 'month', 'year'] as const;
export type MoneyUnit = (typeof MONEY_UNITS)[number];

/** 10 Millionen je Betrag: weit genug und sicher innerhalb von 32 Bit */
export const MAX_MONEY = 1_000_000_000;
/** Konten, Kategorien, Ziele und so weiter, jeweils */
export const MAX_MONEY_ITEMS = 200;
export const MAX_MONEY_IMPORT = 3000;
/** Längster abfragbarer Zeitraum in Tagen */
export const MAX_MONEY_DAYS = 800;

const day = z.iso.date().refine((d) => d >= '1970-01-01' && d < '2200-01-01');
const cents = z.number().int().min(-MAX_MONEY).max(MAX_MONEY);
const nonZero = cents.refine((n) => n !== 0);
const positive = z.number().int().min(1).max(MAX_MONEY);
const name = z.string().trim().min(1).max(80);
const color = z.enum(MONEY_COLORS);
const note = z.string().trim().max(300);

const account = {
  name,
  kind: z.enum(MONEY_ACCOUNT_KINDS),
  color,
  /** Heutiger Stand; der Anfangsstand wird daraus gerechnet */
  balance: cents,
};
export const createMoneyAccountSchema = z
  .object({
    ...account,
    kind: account.kind.default('bank'),
    color: color.default('green'),
    balance: cents.default(0),
  })
  .strict();
export type CreateMoneyAccountInput = z.input<typeof createMoneyAccountSchema>;
export const updateMoneyAccountSchema = z
  .object({ ...account, archived: z.boolean() })
  .partial()
  .strict();
export type UpdateMoneyAccountInput = z.input<typeof updateMoneyAccountSchema>;

export const moneySetupSchema = z
  .object({
    currency: z.enum(MONEY_CURRENCIES),
    /** Sprache der ersten Kategorien */
    locale: z.enum(['de', 'en']).default('de'),
    accounts: z.array(createMoneyAccountSchema).min(1).max(10),
  })
  .strict();
export type MoneySetupInput = z.input<typeof moneySetupSchema>;
export const updateMoneyProfileSchema = z
  .object({ currency: z.enum(MONEY_CURRENCIES), budget: positive.nullable() })
  .partial()
  .strict();
export type UpdateMoneyProfileInput = z.input<typeof updateMoneyProfileSchema>;

const category = {
  name,
  icon: pageIconSchema.nullable(),
  color,
  kind: z.enum(MONEY_KINDS),
  budget: positive.nullable(),
};
export const createMoneyCategorySchema = z
  .object({
    ...category,
    icon: category.icon.default(null),
    color: color.default('gray'),
    kind: category.kind.default('expense'),
    budget: category.budget.default(null),
  })
  .strict();
export type CreateMoneyCategoryInput = z.input<typeof createMoneyCategorySchema>;
export const updateMoneyCategorySchema = z.object(category).partial().strict();
export type UpdateMoneyCategoryInput = z.input<typeof updateMoneyCategorySchema>;

const entry = {
  accountId: z.uuid(),
  /** Gesetzt: Umbuchung dorthin, dann ist der Betrag negativ */
  toAccountId: z.uuid().nullable(),
  categoryId: z.uuid().nullable(),
  day,
  amount: nonZero,
  note,
};
export const createMoneyEntrySchema = z
  .object({
    ...entry,
    toAccountId: entry.toAccountId.default(null),
    categoryId: entry.categoryId.default(null),
    note: note.default(''),
  })
  .strict();
export type CreateMoneyEntryInput = z.input<typeof createMoneyEntrySchema>;
export const updateMoneyEntrySchema = z.object(entry).partial().strict();
export type UpdateMoneyEntryInput = z.input<typeof updateMoneyEntrySchema>;
export const moneyRangeSchema = z
  .object({ from: day, to: day })
  .refine((r) => r.from <= r.to && dayDiff(r.from, r.to) <= MAX_MONEY_DAYS);

const recurring = {
  accountId: z.uuid(),
  categoryId: z.uuid().nullable(),
  name,
  amount: nonZero,
  unit: z.enum(MONEY_UNITS),
  every: z.number().int().min(1).max(24),
  startDay: day,
  endDay: day.nullable(),
};
export const createMoneyRecurringSchema = z
  .object({
    ...recurring,
    categoryId: recurring.categoryId.default(null),
    every: recurring.every.default(1),
    endDay: recurring.endDay.default(null),
  })
  .strict();
export type CreateMoneyRecurringInput = z.input<typeof createMoneyRecurringSchema>;
export const updateMoneyRecurringSchema = z
  .object({ ...recurring, active: z.boolean() })
  .partial()
  .strict();
export type UpdateMoneyRecurringInput = z.input<typeof updateMoneyRecurringSchema>;

const goal = {
  name,
  icon: pageIconSchema.nullable(),
  color,
  target: positive,
  monthly: positive.nullable(),
  /** Mit Konto zählt dessen Stand, ohne zählt, was eingezahlt wurde */
  accountId: z.uuid().nullable(),
};
export const createMoneyGoalSchema = z
  .object({
    ...goal,
    icon: goal.icon.default(null),
    color: color.default('green'),
    monthly: goal.monthly.default(null),
    accountId: goal.accountId.default(null),
    saved: z.number().int().min(0).max(MAX_MONEY).default(0),
  })
  .strict();
export type CreateMoneyGoalInput = z.input<typeof createMoneyGoalSchema>;
export const updateMoneyGoalSchema = z.object(goal).partial().strict();
export type UpdateMoneyGoalInput = z.input<typeof updateMoneyGoalSchema>;
/** Einzahlen (positiv) oder herausnehmen */
export const moneyDepositSchema = z.object({ amount: nonZero }).strict();

const debt = { person: name, amount: nonZero, note, day };
export const createMoneyDebtSchema = z.object({ ...debt, note: note.default('') }).strict();
export type CreateMoneyDebtInput = z.input<typeof createMoneyDebtSchema>;
export const updateMoneyDebtSchema = z
  .object({ ...debt, settled: z.boolean() })
  .partial()
  .strict();
export type UpdateMoneyDebtInput = z.input<typeof updateMoneyDebtSchema>;

export const moneyImportSchema = z
  .object({
    accountId: z.uuid(),
    /** Nur prüfen, was schon da ist, nichts speichern */
    dryRun: z.boolean().default(false),
    rows: z
      .array(
        z
          .object({
            key: z.string().min(1).max(200),
            day,
            amount: nonZero,
            note,
            categoryId: z.uuid().nullable().default(null),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_MONEY_IMPORT),
  })
  .strict();
export type MoneyImportInput = z.input<typeof moneyImportSchema>;
/** duplicate: schon eingelesen; similar: gleicher Betrag um denselben Tag von Hand eingetragen */
export type MoneyImportState = 'new' | 'duplicate' | 'similar';
export interface MoneyImportDto {
  /** Je Zeile in der Reihenfolge der Anfrage */
  states: MoneyImportState[];
  created: number;
}

export interface MoneyAccountDto {
  id: string;
  name: string;
  kind: MoneyAccountKind;
  color: MoneyColor;
  balance: number;
  archived: boolean;
  /** Ohne Buchungen lässt sich ein Konto löschen, sonst nur archivieren */
  used: boolean;
}
export interface MoneyCategoryDto {
  id: string;
  name: string;
  icon: PageIcon | null;
  color: MoneyColor;
  kind: MoneyKind;
  budget: number | null;
}
export interface MoneyEntryDto {
  id: string;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  day: string;
  amount: number;
  note: string;
  recurring: boolean;
}
export interface MoneyRecurringDto {
  id: string;
  accountId: string;
  categoryId: string | null;
  name: string;
  amount: number;
  unit: MoneyUnit;
  every: number;
  startDay: string;
  endDay: string | null;
  nextDay: string | null;
  active: boolean;
}
export interface MoneyGoalDto {
  id: string;
  accountId: string | null;
  name: string;
  icon: PageIcon | null;
  color: MoneyColor;
  target: number;
  saved: number;
  monthly: number | null;
}
export interface MoneyDebtDto {
  id: string;
  person: string;
  amount: number;
  note: string;
  day: string;
  settled: boolean;
}
export interface MoneyDto {
  /** Vor der Einrichtung gibt es weder Konten noch Kategorien */
  ready: boolean;
  today: string;
  currency: MoneyCurrency;
  budget: number | null;
  accounts: MoneyAccountDto[];
  categories: MoneyCategoryDto[];
  recurring: MoneyRecurringDto[];
  goals: MoneyGoalDto[];
  debts: MoneyDebtDto[];
  /** Zuletzt gewählte Kategorie je Händler (merchantKey) */
  learned: Record<string, string>;
}
export interface MoneySummaryDto {
  currency: MoneyCurrency;
  /** Ausgaben dieses Monats */
  spent: number;
  budget: MoneyBudget | null;
}

// ------------------------------------------------------------------ Tage

const num = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
export const dayDiff = (from: string, to: string) => num(to) - num(from);
export const plusDays = (d: string, n: number) =>
  new Date((num(d) + n) * 86_400_000).toISOString().slice(0, 10);
/** Letzter Tag eines Monats (JJJJ-MM) */
export const monthEnd = (month: string) => plusDays(plusMonths(`${month}-01`, 1), -1);
export const shiftMonth = (month: string, n: number) => plusMonths(`${month}-01`, n).slice(0, 7);

// ------------------------------------------------------------------ Wiederkehrendes

type Rule = Pick<MoneyRecurringDto, 'startDay' | 'unit' | 'every' | 'endDay'>;

/** Der n-te Termin. Immer ab dem ersten gerechnet: 31.1., 28.2., 31.3. */
export function recurringDay(rule: Rule, n: number): string {
  if (rule.unit === 'week') return plusDays(rule.startDay, 7 * rule.every * n);
  return plusMonths(rule.startDay, (rule.unit === 'year' ? 12 : 1) * rule.every * n);
}

/** Erster Termin ab `from` (einschließlich); null nach dem Enddatum */
export function nextRecurring(rule: Rule, from: string): string | null {
  const length = { week: 7, month: 31, year: 366 }[rule.unit] * rule.every;
  // Eher zu früh anfangen: Kein Monat ist länger als 31 Tage
  let n = Math.max(0, Math.floor(dayDiff(rule.startDay, from) / length));
  let d = recurringDay(rule, n);
  while (d < from) d = recurringDay(rule, ++n);
  return rule.endDay && d > rule.endDay ? null : d;
}

const PER_YEAR: Record<MoneyUnit, number> = { week: 52, month: 12, year: 1 };
/** Summe je Jahr und je Monat, getrennt nach Einnahmen und Ausgaben (beide positiv) */
export function recurringTotals(
  list: Pick<MoneyRecurringDto, 'amount' | 'unit' | 'every' | 'nextDay' | 'active'>[],
) {
  const year = { expense: 0, income: 0 };
  for (const r of list)
    if (r.active && r.nextDay)
      year[r.amount < 0 ? 'expense' : 'income'] +=
        (Math.abs(r.amount) * PER_YEAR[r.unit]) / r.every;
  const round = (n: number) => ({
    expense: Math.round(year.expense / n),
    income: Math.round(year.income / n),
  });
  return { year: round(1), month: round(12) };
}

// ------------------------------------------------------------------ Auswertung

type Flow = Pick<MoneyEntryDto, 'amount' | 'categoryId' | 'toAccountId'>;
type Kinds = Pick<MoneyCategoryDto, 'id' | 'kind'>[];

/**
 * Teilt eine Buchung in Ausgabe und Einnahme. Eine Erstattung in einer Ausgaben-Kategorie senkt
 * die Ausgaben. Umbuchungen zählen nicht.
 */
export function moneyFlow(categories: Kinds): (e: Flow) => { expense: number; income: number } {
  const kinds = new Map(categories.map((c) => [c.id, c.kind]));
  return (e) => {
    if (e.toAccountId) return { expense: 0, income: 0 };
    const kind = (e.categoryId && kinds.get(e.categoryId)) || (e.amount < 0 ? 'expense' : 'income');
    return kind === 'expense'
      ? { expense: -e.amount, income: 0 }
      : { expense: 0, income: e.amount };
  };
}

export interface MoneyBudget {
  budget: number;
  spent: number;
  /** Negativ, wenn das Budget überzogen ist */
  left: number;
  /** Bis Monatsende je Tag, heute mitgezählt; null außerhalb des laufenden Monats */
  perDay: number | null;
}
export function budgetStatus(
  budget: number,
  spent: number,
  month: string,
  today: string,
): MoneyBudget {
  const left = budget - spent;
  const days = month === today.slice(0, 7) ? dayDiff(today, monthEnd(month)) + 1 : null;
  return { budget, spent, left, perDay: days && Math.floor(Math.max(0, left) / days) };
}

export interface MoneyMonth {
  expense: number;
  income: number;
  /** Ausgaben des Vormonats, im laufenden Monat bis zum selben Tag */
  before: number;
  /** Ganzer Vormonat */
  previous: { expense: number; income: number };
  /** Aufsummierte Ausgaben je Tag; im laufenden Monat bis heute */
  curve: number[];
  previousCurve: number[];
  categories: { id: string | null; expense: number; before: number }[];
  largest: MoneyEntryDto[];
  /** Budget für alles, sonst über alle Kategorien mit Budget */
  budget: MoneyBudget | null;
}

/** `entries` enthält mindestens diesen Monat und den davor */
export function moneyMonth(
  entries: MoneyEntryDto[],
  data: { categories: Pick<MoneyCategoryDto, 'id' | 'kind' | 'budget'>[]; budget: number | null },
  month: string,
  today: string,
): MoneyMonth {
  const flow = moneyFlow(data.categories);
  const prev = shiftMonth(month, -1);
  const running = month === today.slice(0, 7);
  const until = running ? Number(today.slice(8)) : 31;
  const of = (m: string) => entries.filter((e) => e.day.startsWith(m));
  const now = of(month);
  const then = of(prev);
  const sum = (list: MoneyEntryDto[], key: 'expense' | 'income') =>
    list.reduce((n, e) => n + flow(e)[key], 0);
  const curve = (list: MoneyEntryDto[], days: number) => {
    const byDay = new Array<number>(days).fill(0);
    for (const e of list) {
      const i = Number(e.day.slice(8)) - 1;
      if (i < days) byDay[i]! += flow(e).expense;
    }
    let n = 0;
    return byDay.map((c) => (n += c));
  };
  const sameTime = then.filter((e) => Number(e.day.slice(8)) <= until);
  const byCategory = new Map<string | null, { expense: number; before: number }>();
  const known = new Set(data.categories.map((c) => c.id));
  for (const [list, key] of [
    [now, 'expense'],
    [sameTime, 'before'],
  ] as const)
    for (const e of list) {
      const { expense } = flow(e);
      if (!expense) continue;
      const id = e.categoryId && known.has(e.categoryId) ? e.categoryId : null;
      const c = byCategory.get(id) ?? { expense: 0, before: 0 };
      c[key] += expense;
      byCategory.set(id, c);
    }
  const expense = sum(now, 'expense');
  const budgets = data.categories.filter((c) => c.kind === 'expense' && c.budget);
  const total = data.budget ?? budgets.reduce((n, c) => n + c.budget!, 0);
  const spent =
    data.budget !== null
      ? expense
      : budgets.reduce((n, c) => n + (byCategory.get(c.id)?.expense ?? 0), 0);
  return {
    expense,
    income: sum(now, 'income'),
    before: sum(sameTime, 'expense'),
    previous: { expense: sum(then, 'expense'), income: sum(then, 'income') },
    curve: curve(now, running ? until : Number(monthEnd(month).slice(8))),
    previousCurve: curve(then, Number(monthEnd(prev).slice(8))),
    categories: [...byCategory]
      .map(([id, c]) => ({ id, ...c }))
      .sort((a, b) => b.expense - a.expense || b.before - a.before),
    largest: now
      .filter((e) => flow(e).expense > 0)
      .sort((a, b) => a.amount - b.amount)
      .slice(0, 5),
    budget: total ? budgetStatus(total, spent, month, today) : null,
  };
}

export interface MoneyYear {
  expense: number;
  income: number;
  months: { month: string; expense: number; income: number }[];
  categories: { id: string | null; expense: number }[];
}
export function moneyYear(entries: MoneyEntryDto[], categories: Kinds, year: string): MoneyYear {
  const flow = moneyFlow(categories);
  const known = new Set(categories.map((c) => c.id));
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: `${year}-${String(i + 1).padStart(2, '0')}`,
    expense: 0,
    income: 0,
  }));
  const byCategory = new Map<string | null, number>();
  for (const e of entries) {
    if (!e.day.startsWith(year)) continue;
    const f = flow(e);
    const m = months[Number(e.day.slice(5, 7)) - 1]!;
    m.expense += f.expense;
    m.income += f.income;
    const id = e.categoryId && known.has(e.categoryId) ? e.categoryId : null;
    if (f.expense) byCategory.set(id, (byCategory.get(id) ?? 0) + f.expense);
  }
  return {
    expense: months.reduce((n, m) => n + m.expense, 0),
    income: months.reduce((n, m) => n + m.income, 0),
    months,
    categories: [...byCategory]
      .map(([id, expense]) => ({ id, expense }))
      .sort((a, b) => b.expense - a.expense),
  };
}

/** Tag, an dem ein Sparziel mit dieser Rate erreicht ist; null ohne Rate oder in ferner Zukunft */
export function goalReached(
  goal: Pick<MoneyGoalDto, 'target' | 'saved' | 'monthly'>,
  today: string,
): string | null {
  const rest = goal.target - goal.saved;
  if (rest <= 0) return today;
  if (!goal.monthly) return null;
  const months = Math.ceil(rest / goal.monthly);
  return months > 1200 ? null : plusMonths(today, months);
}
