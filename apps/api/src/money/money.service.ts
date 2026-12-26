import { Injectable } from '@nestjs/common';
import { Prisma, type MoneyEntry, type MoneyRecurring } from '@jotion/db';
import { dayInZone, safeTimeZone } from '@jotion/query';
import {
  createMoneyAccountSchema,
  createMoneyCategorySchema,
  createMoneyDebtSchema,
  createMoneyGoalSchema,
  createMoneyRecurringSchema,
  MAX_MONEY,
  MAX_MONEY_ITEMS,
  merchantKey,
  MONEY_STARTER,
  moneyDepositSchema,
  moneyMonth,
  moneySetupSchema,
  nextRecurring,
  plusDays,
  updateMoneyAccountSchema,
  updateMoneyCategorySchema,
  updateMoneyDebtSchema,
  updateMoneyGoalSchema,
  updateMoneyProfileSchema,
  updateMoneyRecurringSchema,
  type MoneyAccountDto,
  type MoneyAccountKind,
  type MoneyColor,
  type MoneyCurrency,
  type MoneyDto,
  type MoneyEntryDto,
  type MoneyKind,
  type MoneySummaryDto,
  type MoneyUnit,
  type PageIcon,
} from '@jotion/shared';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);
const json = (v: object | null) => (v ? (v as Prisma.InputJsonValue) : Prisma.DbNull);
export const entryDto = (e: MoneyEntry): MoneyEntryDto => ({
  id: e.id,
  accountId: e.accountId,
  toAccountId: e.toAccountId,
  categoryId: e.categoryId,
  day: toDay(e.day),
  amount: e.amount,
  note: e.note,
  recurring: Boolean(e.recurringId),
});

/** So viele verpasste Termine je Eintrag holt ein Abruf höchstens nach, der nächste macht weiter */
const CATCH_UP = 500;

/**
 * Geld gehört immer genau einer Person: Jede Abfrage enthält ihre ID, fremde Einträge sind 404,
 * auch für Owner und Admins.
 */
@Injectable()
export class MoneyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  private today(tz: string | undefined): string {
    return dayInZone(Date.now(), safeTimeZone(tz));
  }

  async get(user: AuthUser, workspaceId: string, tz?: string): Promise<MoneyDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const where = { userId: user.id, workspaceId };
    const today = this.today(tz);
    await this.book(where, today);
    const db = this.prisma.client;
    const [profile, accounts, categories, recurring, goals, debts, learned] = await Promise.all([
      db.moneyProfile.findUnique({ where: { userId_workspaceId: where } }),
      this.accounts(where, today),
      db.moneyCategory.findMany({ where, orderBy: { createdAt: 'asc' } }),
      db.moneyRecurring.findMany({
        where,
        orderBy: [{ nextDay: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
      }),
      db.moneyGoal.findMany({ where, orderBy: { createdAt: 'asc' } }),
      // Erledigte bleiben eine Weile sichtbar, falls man sich vertan hat
      db.moneyDebt.findMany({
        where: {
          ...where,
          OR: [{ settledAt: null }, { settledAt: { gt: new Date(Date.now() - 30 * 86_400_000) } }],
        },
        orderBy: [{ day: 'desc' }, { createdAt: 'desc' }],
      }),
      db.$queryRaw<{ merchant: string; category: string }[]>`
        SELECT DISTINCT ON (merchant) merchant, category_id::text AS category
          FROM (SELECT merchant, category_id, created_at FROM money_entries
                 WHERE user_id = ${user.id}::uuid AND workspace_id = ${workspaceId}::uuid
                   AND merchant <> '' AND category_id IS NOT NULL
                 ORDER BY created_at DESC LIMIT 2000) e
         ORDER BY merchant, created_at DESC`,
    ]);
    const balance = new Map(accounts.map((a) => [a.id, a.balance]));
    return {
      ready: Boolean(profile),
      today,
      currency: (profile?.currency ?? 'EUR') as MoneyCurrency,
      budget: profile?.budget ?? null,
      accounts,
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        icon: c.icon as PageIcon | null,
        color: c.color as MoneyColor,
        kind: c.kind as MoneyKind,
        budget: c.budget,
      })),
      recurring: recurring.map((r) => ({
        id: r.id,
        accountId: r.accountId,
        categoryId: r.categoryId,
        name: r.name,
        amount: r.amount,
        ...rule(r),
        nextDay: r.nextDay && toDay(r.nextDay),
        active: r.active,
      })),
      goals: goals.map((g) => ({
        id: g.id,
        accountId: g.accountId,
        name: g.name,
        icon: g.icon as PageIcon | null,
        color: g.color as MoneyColor,
        target: g.target,
        saved: g.accountId ? Math.max(0, balance.get(g.accountId) ?? 0) : g.saved,
        monthly: g.monthly,
      })),
      debts: debts.map((d) => ({
        id: d.id,
        person: d.person,
        amount: d.amount,
        note: d.note,
        day: toDay(d.day),
        settled: Boolean(d.settledAt),
      })),
      learned: Object.fromEntries(learned.map((l) => [l.merchant, l.category])),
    };
  }

  /** Nur Zahlen für Seitenleiste und Übersicht; null vor der Einrichtung */
  async summary(user: AuthUser, workspaceId: string, tz?: string): Promise<MoneySummaryDto | null> {
    await this.perms.requireMember(user.id, workspaceId);
    const where = { userId: user.id, workspaceId };
    const profile = await this.prisma.client.moneyProfile.findUnique({
      where: { userId_workspaceId: where },
    });
    if (!profile) return null;
    const today = this.today(tz);
    await this.book(where, today);
    const month = today.slice(0, 7);
    const [categories, entries] = await Promise.all([
      this.prisma.client.moneyCategory.findMany({ where }),
      this.prisma.client.moneyEntry.findMany({
        where: { ...where, day: { gte: toDate(`${month}-01`), lte: toDate(today) } },
      }),
    ]);
    const m = moneyMonth(
      entries.map(entryDto),
      {
        categories: categories.map((c) => ({ ...c, kind: c.kind as MoneyKind })),
        budget: profile.budget,
      },
      month,
      today,
    );
    return { currency: profile.currency as MoneyCurrency, spent: m.expense, budget: m.budget };
  }

  /** Währung, erste Konten und Kategorien in der Sprache der Person; geht nur einmal */
  async setup(user: AuthUser, workspaceId: string, body: unknown): Promise<void> {
    await this.perms.requireMember(user.id, workspaceId);
    const { currency, locale, accounts } = parse(moneySetupSchema, body);
    const where = { userId: user.id, workspaceId };
    const at = Date.now();
    await this.prisma.client.$transaction([
      this.prisma.client.moneyProfile.create({ data: { ...where, currency } }),
      this.prisma.client.moneyAccount.createMany({
        data: accounts.map(({ balance, ...a }, i) => ({
          ...where,
          ...a,
          opening: balance,
          createdAt: new Date(at + i),
        })),
      }),
      this.prisma.client.moneyCategory.createMany({
        data: MONEY_STARTER.map((c, i) => ({
          ...where,
          name: c[locale],
          icon: { type: 'emoji', value: c.icon },
          color: c.color,
          kind: c.kind,
          createdAt: new Date(at + i),
        })),
      }),
    ]);
  }

  async updateProfile(user: AuthUser, workspaceId: string, body: unknown): Promise<void> {
    await this.perms.requireMember(user.id, workspaceId);
    const data = parse(updateMoneyProfileSchema, body);
    const { count } = await this.prisma.client.moneyProfile.updateMany({
      where: { userId: user.id, workspaceId },
      data,
    });
    if (!count) throw notFound('Geld');
  }

  // ---------------------------------------------------------------- Konten

  private async accounts(
    where: { userId: string; workspaceId: string },
    today: string,
  ): Promise<MoneyAccountDto[]> {
    const accounts = await this.prisma.client.moneyAccount.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { entries: true, incoming: true, recurring: true } } },
    });
    const moved = await this.moved(
      accounts.map((a) => a.id),
      today,
    );
    return accounts.map((a) => ({
      id: a.id,
      name: a.name,
      kind: a.kind as MoneyAccountKind,
      color: a.color as MoneyColor,
      balance: a.opening + (moved.get(a.id) ?? 0),
      archived: a.archived,
      used: a._count.entries + a._count.incoming + a._count.recurring > 0,
    }));
  }

  /** Summe aller Buchungen bis heute je Konto; Umbuchungen kommen auf der anderen Seite an */
  private async moved(ids: string[], today: string): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.client.$queryRaw<{ id: string; sum: bigint }[]>`
      SELECT id::text, sum(amount)::bigint AS sum FROM (
        SELECT account_id AS id, amount FROM money_entries
         WHERE account_id = ANY(${ids}::uuid[]) AND day <= ${today}::date
        UNION ALL
        SELECT to_account_id, -amount FROM money_entries
         WHERE to_account_id = ANY(${ids}::uuid[]) AND day <= ${today}::date
      ) m GROUP BY id`;
    return new Map(rows.map((r) => [r.id, Number(r.sum)]));
  }

  async createAccount(user: AuthUser, workspaceId: string, body: unknown): Promise<{ id: string }> {
    const { balance, ...data } = parse(createMoneyAccountSchema, body);
    const where = await this.requireReady(user, workspaceId);
    this.requireSpace(await this.prisma.client.moneyAccount.count({ where }));
    return this.prisma.client.moneyAccount.create({
      data: { ...where, ...data, opening: balance },
      select: { id: true },
    });
  }

  async updateAccount(user: AuthUser, id: string, body: unknown, tz?: string): Promise<void> {
    const { balance, ...data } = parse(updateMoneyAccountSchema, body);
    const account = await this.prisma.client.moneyAccount.findFirst({
      where: { id, userId: user.id },
    });
    if (!account) throw notFound('Konto');
    let opening: number | undefined;
    if (balance !== undefined) {
      // Den Stand berichtigen ändert den Anfangsstand, nicht die Buchungen
      opening = balance - ((await this.moved([id], this.today(tz))).get(id) ?? 0);
      if (Math.abs(opening) > 2 * MAX_MONEY)
        throw new AppError('validation_failed', 'Der Betrag ist zu groß');
    }
    await this.prisma.client.moneyAccount.update({
      where: { id },
      data: { ...data, ...(opening !== undefined && { opening }) },
    });
  }

  /** Mit Buchungen nur archivieren: Sonst verschwänden sie und Umbuchungen stimmten nicht mehr */
  async removeAccount(user: AuthUser, id: string): Promise<void> {
    const { count } = await this.prisma.client.moneyAccount.deleteMany({
      where: {
        id,
        userId: user.id,
        entries: { none: {} },
        incoming: { none: {} },
        recurring: { none: {} },
      },
    });
    if (count) return;
    if (await this.prisma.client.moneyAccount.findFirst({ where: { id, userId: user.id } }))
      throw new AppError('conflict', 'Konten mit Buchungen lassen sich nur archivieren');
    throw notFound('Konto');
  }

  // ---------------------------------------------------------------- Kategorien

  async createCategory(
    user: AuthUser,
    workspaceId: string,
    body: unknown,
  ): Promise<{ id: string }> {
    const input = parse(createMoneyCategorySchema, body);
    const where = await this.requireReady(user, workspaceId);
    this.requireSpace(await this.prisma.client.moneyCategory.count({ where }));
    return this.prisma.client.moneyCategory.create({
      data: { ...where, ...input, icon: json(input.icon) },
      select: { id: true },
    });
  }

  async updateCategory(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { icon, ...data } = parse(updateMoneyCategorySchema, body);
    const { count } = await this.prisma.client.moneyCategory.updateMany({
      where: { id, userId: user.id },
      data: { ...data, ...(icon !== undefined && { icon: json(icon) }) },
    });
    if (!count) throw notFound('Kategorie');
  }

  async removeCategory(user: AuthUser, id: string): Promise<void> {
    const { count } = await this.prisma.client.moneyCategory.deleteMany({
      where: { id, userId: user.id },
    });
    if (!count) throw notFound('Kategorie');
  }

  // ---------------------------------------------------------------- Wiederkehrendes

  /**
   * Bucht alle fälligen Termine. Die Zeilen sind währenddessen gesperrt und rücken in derselben
   * Transaktion weiter, zwei gleichzeitige Abrufe buchen also nicht doppelt; der eindeutige
   * Schlüssel (Eintrag, Tag) sichert das zusätzlich ab. Eine gelöschte Buchung kommt nicht wieder.
   */
  private async book(where: { userId: string; workspaceId: string }, today: string): Promise<void> {
    const due = { ...where, active: true, nextDay: { lte: toDate(today) } };
    if (!(await this.prisma.client.moneyRecurring.count({ where: due }))) return;
    await this.prisma.client.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id::text FROM money_recurring
         WHERE user_id = ${where.userId}::uuid AND workspace_id = ${where.workspaceId}::uuid
           AND active AND next_day <= ${today}::date
         ORDER BY id FOR UPDATE`;
      const rows = await tx.moneyRecurring.findMany({
        where: { id: { in: locked.map((l) => l.id) } },
      });
      for (const r of rows) {
        const days: string[] = [];
        let next = r.nextDay && toDay(r.nextDay);
        while (next && next <= today && days.length < CATCH_UP) {
          days.push(next);
          next = nextRecurring(rule(r), plusDays(next, 1));
        }
        if (!days.length) continue;
        await tx.moneyEntry.createMany({
          data: days.map((day) => ({
            ...where,
            accountId: r.accountId,
            categoryId: r.categoryId,
            recurringId: r.id,
            day: toDate(day),
            amount: r.amount,
            note: r.name,
            merchant: merchantKey(r.name),
          })),
          skipDuplicates: true,
        });
        await tx.moneyRecurring.update({
          where: { id: r.id },
          data: { nextDay: next && toDate(next), lastDay: toDate(days.at(-1)!) },
        });
      }
    });
  }

  async createRecurring(
    user: AuthUser,
    workspaceId: string,
    body: unknown,
    tz?: string,
  ): Promise<{ id: string }> {
    const input = parse(createMoneyRecurringSchema, body);
    const where = await this.requireReady(user, workspaceId);
    this.requireSpace(await this.prisma.client.moneyRecurring.count({ where }));
    await this.requireRefs(where, input);
    // Ein Beginn in der Vergangenheit gibt nur den Rhythmus vor, gebucht wird ab heute
    const next = nextRecurring(input, this.today(tz));
    return this.prisma.client.moneyRecurring.create({
      data: {
        ...where,
        ...input,
        startDay: toDate(input.startDay),
        endDay: input.endDay ? toDate(input.endDay) : null,
        nextDay: next ? toDate(next) : null,
      },
      select: { id: true },
    });
  }

  async updateRecurring(user: AuthUser, id: string, body: unknown, tz?: string): Promise<void> {
    const input = parse(updateMoneyRecurringSchema, body);
    const today = this.today(tz);
    const owned = await this.prisma.client.moneyRecurring.findFirst({
      where: { id, userId: user.id },
    });
    if (!owned) throw notFound('Eintrag');
    const where = { userId: user.id, workspaceId: owned.workspaceId };
    await this.requireRefs(where, input);
    // Bis heute gilt noch der alte Stand, erst danach die Änderung
    await this.book(where, today);
    const r = await this.prisma.client.moneyRecurring.findUniqueOrThrow({ where: { id } });
    const { startDay, endDay, ...data } = input;
    const now = rule(r);
    const then = {
      startDay: startDay ?? now.startDay,
      unit: input.unit ?? now.unit,
      every: input.every ?? now.every,
      endDay: endDay === undefined ? now.endDay : endDay,
    };
    const moved = (Object.keys(then) as (keyof typeof then)[]).some((k) => then[k] !== now[k]);
    let nextDay: Date | null | undefined;
    if (moved || (input.active && !r.active)) {
      // Nie ein zweites Mal für einen schon gebuchten Tag, nach einer Pause nichts nachholen
      const last = r.lastDay && plusDays(toDay(r.lastDay), 1);
      const next = nextRecurring(then, last && last > today ? last : today);
      nextDay = next ? toDate(next) : null;
    }
    await this.prisma.client.moneyRecurring.update({
      where: { id },
      data: {
        ...data,
        ...(startDay && { startDay: toDate(startDay) }),
        ...(endDay !== undefined && { endDay: endDay ? toDate(endDay) : null }),
        ...(nextDay !== undefined && { nextDay }),
      },
    });
  }

  async removeRecurring(user: AuthUser, id: string): Promise<void> {
    const { count } = await this.prisma.client.moneyRecurring.deleteMany({
      where: { id, userId: user.id },
    });
    if (!count) throw notFound('Eintrag');
  }

  // ---------------------------------------------------------------- Sparziele

  async createGoal(user: AuthUser, workspaceId: string, body: unknown): Promise<{ id: string }> {
    const input = parse(createMoneyGoalSchema, body);
    const where = await this.requireReady(user, workspaceId);
    this.requireSpace(await this.prisma.client.moneyGoal.count({ where }));
    await this.requireFreeAccount(where, input.accountId);
    return this.prisma.client.moneyGoal.create({
      data: { ...where, ...input, icon: json(input.icon) },
      select: { id: true },
    });
  }

  async updateGoal(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { icon, ...data } = parse(updateMoneyGoalSchema, body);
    const goal = await this.prisma.client.moneyGoal.findFirst({ where: { id, userId: user.id } });
    if (!goal) throw notFound('Sparziel');
    await this.requireFreeAccount(
      { userId: user.id, workspaceId: goal.workspaceId },
      data.accountId,
      id,
    );
    await this.prisma.client.moneyGoal.update({
      where: { id },
      data: { ...data, ...(icon !== undefined && { icon: json(icon) }) },
    });
  }

  /** Ein Konto steht höchstens hinter einem Ziel, sonst zählte dasselbe Geld doppelt */
  private async requireFreeAccount(
    where: { userId: string; workspaceId: string },
    accountId: string | null | undefined,
    goalId?: string,
  ): Promise<void> {
    if (!accountId) return;
    await this.requireRefs(where, { accountId });
    const other = await this.prisma.client.moneyGoal.findUnique({ where: { accountId } });
    if (other && other.id !== goalId)
      throw new AppError('conflict', `Das Konto gehört schon zum Sparziel "${other.name}"`);
  }

  async deposit(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { amount } = parse(moneyDepositSchema, body);
    const rows = await this.prisma.client.$executeRaw`
      UPDATE money_goals SET saved = least(${MAX_MONEY}::int, greatest(0, saved + ${amount}::int))
       WHERE id = ${id}::uuid AND user_id = ${user.id}::uuid AND account_id IS NULL`;
    if (!rows) throw notFound('Sparziel');
  }

  async removeGoal(user: AuthUser, id: string): Promise<void> {
    const { count } = await this.prisma.client.moneyGoal.deleteMany({
      where: { id, userId: user.id },
    });
    if (!count) throw notFound('Sparziel');
  }

  // ---------------------------------------------------------------- Offene Beträge

  async createDebt(user: AuthUser, workspaceId: string, body: unknown): Promise<{ id: string }> {
    const input = parse(createMoneyDebtSchema, body);
    const where = await this.requireReady(user, workspaceId);
    this.requireSpace(
      await this.prisma.client.moneyDebt.count({ where: { ...where, settledAt: null } }),
    );
    return this.prisma.client.moneyDebt.create({
      data: { ...where, ...input, day: toDate(input.day) },
      select: { id: true },
    });
  }

  async updateDebt(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { settled, day, ...data } = parse(updateMoneyDebtSchema, body);
    const { count } = await this.prisma.client.moneyDebt.updateMany({
      where: { id, userId: user.id },
      data: {
        ...data,
        ...(day && { day: toDate(day) }),
        ...(settled !== undefined && { settledAt: settled ? new Date() : null }),
      },
    });
    if (!count) throw notFound('Betrag');
  }

  async removeDebt(user: AuthUser, id: string): Promise<void> {
    const { count } = await this.prisma.client.moneyDebt.deleteMany({
      where: { id, userId: user.id },
    });
    if (!count) throw notFound('Betrag');
  }

  // ---------------------------------------------------------------- Gemeinsames

  /** Konten und Kategorien in einer Eingabe müssen der Person gehören, sonst 404 */
  async requireRefs(
    where: { userId: string; workspaceId: string },
    refs: { accountId?: string; toAccountId?: string | null; categoryId?: string | null },
  ): Promise<void> {
    const accounts = [...new Set([refs.accountId, refs.toAccountId].filter((id) => !!id))];
    const [found, category] = await Promise.all([
      accounts.length
        ? this.prisma.client.moneyAccount.count({
            where: { ...where, id: { in: accounts as string[] } },
          })
        : 0,
      refs.categoryId
        ? this.prisma.client.moneyCategory.count({ where: { ...where, id: refs.categoryId } })
        : 1,
    ]);
    if (found !== accounts.length) throw notFound('Konto');
    if (!category) throw notFound('Kategorie');
  }

  async requireReady(
    user: AuthUser,
    workspaceId: string,
  ): Promise<{ userId: string; workspaceId: string }> {
    await this.perms.requireMember(user.id, workspaceId);
    const where = { userId: user.id, workspaceId };
    if (!(await this.prisma.client.moneyProfile.count({ where })))
      throw new AppError('conflict', 'Richte zuerst "Geld" ein');
    return where;
  }

  private requireSpace(count: number): void {
    if (count >= MAX_MONEY_ITEMS)
      throw new AppError('validation_failed', `Höchstens ${MAX_MONEY_ITEMS} Einträge`);
  }
}

const rule = (r: MoneyRecurring) => ({
  unit: r.unit as MoneyUnit,
  every: r.every,
  startDay: toDay(r.startDay),
  endDay: r.endDay && toDay(r.endDay),
});
