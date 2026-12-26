'use client';

import {
  monthEnd,
  moneyMonth,
  plusDays,
  shiftMonth,
  type MoneyAccountDto,
  type MoneyDto,
  type MoneyEntryDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Plus, Repeat } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { colorVars } from '../../school/use-school';
import { IconButton } from '../../ui/icon-button';
import { AccountDialog } from './item-dialogs';
import { PaceChart } from './pace-chart';
import { ACCOUNT_ICONS, CategoryIcon, Progress, quiet } from './parts';
import { QuickLine } from './quick-line';
import { byId, GREEN, useEntries, useMoneyFormat, type MoneyApi } from './use-money';

/** Monat auswählen; in die Zukunft geht es nicht über den laufenden Monat hinaus */
export function MonthNav({
  month,
  today,
  label,
  onChange,
}: {
  month: string;
  today: string;
  label: string;
  onChange: (m: string) => void;
}) {
  const t = useTranslations('money');
  return (
    <div className="flex items-center gap-0.5">
      <IconButton
        className="size-7"
        aria-label={t('previousMonth')}
        onClick={() => onChange(shiftMonth(month, -1))}
        data-testid="money-month-back"
      >
        <ChevronLeft />
      </IconButton>
      <span className="min-w-[118px] text-center text-[14px] font-medium" data-testid="money-month">
        {label}
      </span>
      <IconButton
        className="size-7"
        aria-label={t('nextMonth')}
        disabled={month >= today.slice(0, 7)}
        onClick={() => onChange(shiftMonth(month, 1))}
        data-testid="money-month-next"
      >
        <ChevronRight />
      </IconButton>
    </div>
  );
}

export function Overview({
  data,
  api,
  month,
  setMonth,
  onEdit,
  onTransfer,
}: {
  data: MoneyDto;
  api: MoneyApi;
  month: string;
  setMonth: (m: string) => void;
  onEdit: (e: MoneyEntryDto) => void;
  onTransfer: () => void;
}) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const before = shiftMonth(month, -1);
  const entries = useEntries(api.ws, `${before}-01`, monthEnd(month));
  const m = entries && moneyMonth(entries, data, month, data.today);
  const shown = entries?.filter((e) => e.day.startsWith(month)) ?? [];
  const running = month === data.today.slice(0, 7);
  return (
    <>
      <QuickLine data={data} api={api} />

      <section
        className="mt-4 grid gap-5 rounded-2xl bg-[color-mix(in_srgb,var(--c-green)_7%,transparent)] p-5 sm:grid-cols-[230px_1fr]"
        data-testid="money-hero"
      >
        <div className="min-w-0">
          <div className="-ml-1.5 mb-3">
            <MonthNav
              month={month}
              today={data.today}
              label={fmt.month(month)}
              onChange={setMonth}
            />
          </div>
          <p className="text-[13px] text-fg-muted">{t('spent')}</p>
          <p
            className="mt-0.5 text-[38px] font-semibold leading-tight tracking-tight tabular-nums"
            data-testid="money-spent"
          >
            {m ? fmt.money(m.expense) : '\u00a0'}
          </p>
          {m?.budget ? (
            <div className="mt-3">
              <Progress
                value={m.budget.spent / m.budget.budget}
                color={GREEN}
                label={t('budget')}
                thick
              />
              <p className="mt-2 text-[14px]" data-testid="money-left">
                {t.rich(m.budget.left < 0 ? 'over' : m.budget.perDay === null ? 'left' : 'perDay', {
                  left: fmt.money(Math.abs(m.budget.left)),
                  day: fmt.money(m.budget.perDay ?? 0),
                  budget: fmt.money(m.budget.budget),
                  b: (c) => <span className="font-semibold">{c}</span>,
                })}
              </p>
            </div>
          ) : (
            m && <p className="mt-3 text-[13px] text-fg-muted">{t('budgetTip')}</p>
          )}
          {m && m.income > 0 && (
            <p className="mt-2 text-[13px] text-fg-muted">
              {t('incomeLine', { amount: fmt.money(m.income) })}
            </p>
          )}
        </div>
        {m && (m.expense > 0 || m.previous.expense > 0) ? (
          <PaceChart
            curve={m.curve}
            previous={m.previousCurve}
            budget={m.budget?.budget ?? null}
            month={month}
            before={before}
            fmt={fmt}
          />
        ) : (
          <p className="self-center text-balance text-center text-[14px] text-fg-muted">
            {m && t(running ? 'noEntriesNow' : 'noEntries')}
          </p>
        )}
      </section>

      <Accounts data={data} api={api} onTransfer={onTransfer} />

      <section className="mt-7" data-testid="money-entries">
        <h2 className="mb-1 text-[15px] font-semibold">{t('entries')}</h2>
        {shown.length > 0 ? (
          <EntryList entries={shown} data={data} onEdit={onEdit} />
        ) : (
          entries && <p className="py-6 text-[14px] text-fg-muted">{t('noEntries')}</p>
        )}
      </section>
    </>
  );
}

function Accounts({
  data,
  api,
  onTransfer,
}: {
  data: MoneyDto;
  api: MoneyApi;
  onTransfer: () => void;
}) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [editing, setEditing] = useState<MoneyAccountDto | 'new' | null>(null);
  const [all, setAll] = useState(false);
  const open = data.accounts.filter((a) => !a.archived);
  const archived = data.accounts.length - open.length;
  return (
    <section className="mt-7">
      <div className="mb-2.5 flex items-center gap-2">
        <h2 className="text-[15px] font-semibold">{t('accounts')}</h2>
        <span className="text-[14px] tabular-nums text-fg-muted" data-testid="money-total">
          {fmt.money(open.reduce((n, a) => n + a.balance, 0))}
        </span>
        {open.length > 1 && (
          <button
            type="button"
            className={cn(quiet, 'ml-auto')}
            onClick={onTransfer}
            data-testid="money-transfer"
          >
            <ArrowLeftRight />
            {t('transfer')}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {(all ? data.accounts : open).map((a) => {
          const Icon = ACCOUNT_ICONS[a.kind];
          const tint = colorVars(a.color);
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => setEditing(a)}
              className={cn('jt-app-card p-3.5 text-left', a.archived && 'opacity-60')}
              style={{ ['--app' as string]: tint.fg }}
              data-testid="money-account-card"
              data-name={a.name}
            >
              <span className="flex items-center gap-1.5 text-[13px] text-fg-muted">
                <Icon className="size-4 shrink-0" style={{ color: tint.fg }} />
                <span className="truncate">{a.name}</span>
              </span>
              <span className="mt-2 block truncate text-[20px] font-semibold tabular-nums tracking-tight">
                {fmt.money(a.balance)}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="flex min-h-[78px] items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border text-[14px] text-fg-muted transition-colors hover:bg-hover"
          data-testid="money-new-account"
        >
          <Plus className="size-4" />
          {t('account')}
        </button>
      </div>
      {archived > 0 && (
        <button type="button" className={cn(quiet, 'mt-2')} onClick={() => setAll(!all)}>
          {t(all ? 'hideArchived' : 'showArchived', { count: archived })}
        </button>
      )}
      {editing && (
        <AccountDialog
          data={data}
          api={api}
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

/** Buchungen nach Tagen, neueste zuerst */
export function EntryList({
  entries,
  data,
  onEdit,
  flat,
}: {
  entries: MoneyEntryDto[];
  data: MoneyDto;
  onEdit: (e: MoneyEntryDto) => void;
  /** Ohne Tagesüberschriften, der Tag steht dann in der Zeile */
  flat?: boolean;
}) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const days = new Map<string, MoneyEntryDto[]>();
  for (const e of entries) {
    const key = flat ? '' : e.day;
    days.set(key, [...(days.get(key) ?? []), e]);
  }
  const label = (day: string) =>
    day === data.today
      ? t('today')
      : day === plusDays(data.today, -1)
        ? t('yesterday')
        : fmt.weekday(day);
  return (
    <div className="flex flex-col">
      {[...days].map(([day, list]) => (
        <div key={day}>
          {day && (
            <div className="mt-3 flex justify-between border-b border-border pb-1 text-[12px] text-fg-muted">
              <h3>{label(day)}</h3>
              <span className="tabular-nums">
                {fmt.signed(list.reduce((n, e) => n + (e.toAccountId ? 0 : e.amount), 0))}
              </span>
            </div>
          )}
          <ul>
            {list.map((e) => {
              const category = byId(data.categories, e.categoryId);
              const account = byId(data.accounts, e.accountId)?.name;
              const to = byId(data.accounts, e.toAccountId)?.name;
              const name =
                e.note || category?.name || t(e.toAccountId ? 'kinds.transfer' : 'entry');
              const under = [
                to ? `${account} → ${to}` : null,
                !to && e.note ? category?.name : null,
                flat ? fmt.dayShort(e.day) : null,
                !to && data.accounts.length > 1 && !flat ? account : null,
              ].filter(Boolean);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(e)}
                    className="-mx-2 flex w-[calc(100%+16px)] items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-hover"
                    data-testid="money-entry"
                  >
                    <CategoryIcon category={category} transfer={!!e.toAccountId} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[15px]">
                        <span className="truncate">{name}</span>
                        {e.recurring && (
                          <Repeat
                            className="size-3.5 shrink-0 text-fg-subtle"
                            aria-label={t('recurring')}
                          />
                        )}
                      </span>
                      <span className="block truncate text-[12px] text-fg-muted">
                        {under.join(' · ')}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'shrink-0 text-[15px] tabular-nums',
                        e.toAccountId
                          ? 'text-fg-muted'
                          : e.amount > 0 && 'font-medium text-[var(--c-green)]',
                      )}
                    >
                      {e.toAccountId ? fmt.money(-e.amount) : fmt.signed(e.amount)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
