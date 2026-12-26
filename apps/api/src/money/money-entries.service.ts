import { Injectable } from '@nestjs/common';
import {
  createMoneyEntrySchema,
  dayDiff,
  merchantKey,
  moneyCsvAmount,
  moneyCsvText,
  moneyImportSchema,
  moneyRangeSchema,
  plusDays,
  toCsv,
  updateMoneyEntrySchema,
  type MoneyEntryDto,
  type MoneyImportDto,
  type MoneyImportState,
} from '@jotion/shared';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { entryDto, MoneyService } from './money.service';

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);

/** So viele Tage dürfen Handeintrag und Kontoauszug auseinanderliegen */
const SIMILAR_DAYS = 3;

/** Buchungen, Kontoauszug einlesen und Ausgabe als CSV; immer nur für die eigene Person */
@Injectable()
export class MoneyEntriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly money: MoneyService,
  ) {}

  async list(user: AuthUser, workspaceId: string, query: unknown): Promise<MoneyEntryDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const { from, to } = parse(moneyRangeSchema, query);
    const rows = await this.prisma.client.moneyEntry.findMany({
      where: { userId: user.id, workspaceId, day: { gte: toDate(from), lte: toDate(to) } },
      orderBy: [{ day: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map(entryDto);
  }

  async create(user: AuthUser, workspaceId: string, body: unknown): Promise<MoneyEntryDto> {
    const input = parse(createMoneyEntrySchema, body);
    const where = await this.money.requireReady(user, workspaceId);
    await this.money.requireRefs(where, input);
    this.checkTransfer(input);
    const entry = await this.prisma.client.moneyEntry.create({
      data: {
        ...where,
        ...input,
        day: toDate(input.day),
        merchant: merchantKey(input.note),
      },
    });
    return entryDto(entry);
  }

  async update(user: AuthUser, id: string, body: unknown): Promise<void> {
    const input = parse(updateMoneyEntrySchema, body);
    const old = await this.prisma.client.moneyEntry.findFirst({ where: { id, userId: user.id } });
    if (!old) throw notFound('Buchung');
    await this.money.requireRefs({ userId: user.id, workspaceId: old.workspaceId }, input);
    this.checkTransfer({ ...old, ...input });
    const { day, ...data } = input;
    await this.prisma.client.moneyEntry.update({
      where: { id },
      data: {
        ...data,
        ...(day && { day: toDate(day) }),
        ...(data.note !== undefined && { merchant: merchantKey(data.note) }),
      },
    });
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const { count } = await this.prisma.client.moneyEntry.deleteMany({
      where: { id, userId: user.id },
    });
    if (!count) throw notFound('Buchung');
  }

  private checkTransfer(e: {
    accountId: string;
    toAccountId: string | null;
    categoryId: string | null;
    amount: number;
  }): void {
    if (e.toAccountId && (e.toAccountId === e.accountId || e.categoryId || e.amount > 0))
      throw new AppError('validation_failed', 'Umbuchung ungültig');
  }

  /**
   * Kontoauszug prüfen oder einlesen. Zeilen mit bekannter Kennung sind Dubletten und kommen nie
   * doppelt hinein (eindeutiger Schlüssel). "similar" meldet von Hand oder automatisch Gebuchtes
   * mit gleichem Betrag, darüber entscheidet die Person.
   */
  async importRows(user: AuthUser, workspaceId: string, body: unknown): Promise<MoneyImportDto> {
    const { accountId, rows, dryRun } = parse(moneyImportSchema, body);
    const where = await this.money.requireReady(user, workspaceId);
    await this.money.requireRefs(where, { accountId });
    const categories = new Set(rows.flatMap((r) => r.categoryId ?? []));
    const found = await this.prisma.client.moneyCategory.count({
      where: { ...where, id: { in: [...categories] } },
    });
    if (found !== categories.size) throw notFound('Kategorie');

    const days = rows.map((r) => r.day).sort();
    const [known, own] = await Promise.all([
      this.prisma.client.moneyEntry.findMany({
        where: { accountId, importKey: { in: rows.map((r) => r.key) } },
        select: { importKey: true },
      }),
      this.prisma.client.moneyEntry.findMany({
        where: {
          ...where,
          importKey: null,
          OR: [{ accountId }, { toAccountId: accountId }],
          day: {
            gte: toDate(plusDays(days[0]!, -SIMILAR_DAYS)),
            lte: toDate(plusDays(days.at(-1)!, SIMILAR_DAYS)),
          },
        },
        select: { day: true, amount: true, accountId: true },
      }),
    ]);
    const keys = new Set(known.map((k) => k.importKey));
    const byAmount = new Map<number, string[]>();
    for (const e of own) {
      const amount = e.accountId === accountId ? e.amount : -e.amount;
      byAmount.set(amount, [...(byAmount.get(amount) ?? []), toDay(e.day)]);
    }
    const states = rows.map((r): MoneyImportState => {
      if (keys.has(r.key)) return 'duplicate';
      keys.add(r.key);
      // Jeder eigene Eintrag erklärt höchstens eine Zeile
      const near = byAmount.get(r.amount);
      const i = near?.findIndex((d) => Math.abs(dayDiff(d, r.day)) <= SIMILAR_DAYS) ?? -1;
      if (i < 0) return 'new';
      near!.splice(i, 1);
      return 'similar';
    });
    if (dryRun) return { states, created: 0 };
    const { count } = await this.prisma.client.moneyEntry.createMany({
      data: rows.flatMap(({ key, day, ...r }, i) =>
        states[i] === 'duplicate'
          ? []
          : [
              {
                ...where,
                ...r,
                accountId,
                day: toDate(day),
                importKey: key,
                merchant: merchantKey(r.note),
              },
            ],
      ),
      skipDuplicates: true,
    });
    return { states, created: count };
  }

  /** Alle Buchungen; Deutsch mit Semikolon und Komma, wie es Tabellenprogramme hier erwarten */
  async export(user: AuthUser, workspaceId: string): Promise<{ name: string; csv: string }> {
    await this.perms.requireMember(user.id, workspaceId);
    const where = { userId: user.id, workspaceId };
    const [profile, rows] = await Promise.all([
      this.prisma.client.moneyProfile.findUnique({ where: { userId_workspaceId: where } }),
      this.prisma.client.moneyEntry.findMany({
        where,
        orderBy: [{ day: 'asc' }, { createdAt: 'asc' }],
        include: { account: true, toAccount: true, category: true },
      }),
    ]);
    const en = user.locale === 'en';
    const head = en
      ? ['Date', 'Amount', 'Currency', 'Note', 'Category', 'Account', 'To account']
      : ['Datum', 'Betrag', 'Währung', 'Notiz', 'Kategorie', 'Konto', 'Auf Konto'];
    const csv = toCsv(
      [
        head,
        ...rows.map((e) => [
          toDay(e.day),
          moneyCsvAmount(e.amount, en ? 'en' : 'de'),
          profile?.currency ?? 'EUR',
          ...[e.note, e.category?.name, e.account.name, e.toAccount?.name].map((v) =>
            moneyCsvText(v ?? ''),
          ),
        ]),
      ],
      en ? ',' : ';',
    );
    return { name: `jotion-${en ? 'money' : 'geld'}.csv`, csv };
  }
}
