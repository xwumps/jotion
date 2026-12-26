'use client';

import {
  budgetStatus,
  dayDiff,
  monthEnd,
  moneyMonth,
  parseAmount,
  recurringTotals,
  shiftMonth,
  type MoneyCategoryDto,
  type MoneyDto,
  type MoneyRecurringDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Plus, Repeat, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { colorVars } from '../../school/use-school';
import { CategoryDialog, RecurringDialog } from './item-dialogs';
import { AmountInput, card, cardTitle, CategoryIcon, Progress, quiet, secondary } from './parts';
import { byId, expenses, GREEN, useEntries, useMoneyFormat, type MoneyApi } from './use-money';

/** Budgets je Kategorie und alles, was sich wiederholt */
export function Plan({ data, api }: { data: MoneyDto; api: MoneyApi }) {
  return (
    <div className="flex flex-col gap-4">
      <Budgets data={data} api={api} />
      <Recurring data={data} api={api} />
    </div>
  );
}

function Budgets({ data, api }: { data: MoneyDto; api: MoneyApi }) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [editing, setEditing] = useState<MoneyCategoryDto | 'new' | null>(null);
  const month = data.today.slice(0, 7);
  const entries = useEntries(api.ws, `${shiftMonth(month, -1)}-01`, monthEnd(month));
  const m = moneyMonth(entries ?? [], data, month, data.today);
  const spent = new Map(m.categories.map((c) => [c.id, c.expense]));
  const list = expenses(data.categories);
  const planned = list.filter((c) => c.budget);
  const income = data.categories.filter((c) => c.kind === 'income');
  const chip = (c: MoneyCategoryDto) => (
    <button
      key={c.id}
      type="button"
      onClick={() => setEditing(c)}
      className="flex h-9 items-center gap-1.5 rounded-full border border-border pl-1.5 pr-3 text-[13px] hover:bg-hover touch:h-11"
      data-testid="money-category"
      data-name={c.name}
    >
      <CategoryIcon category={c} size={24} />
      {c.name}
    </button>
  );
  return (
    <section className={card} data-testid="money-budgets">
      <div className="mb-3 flex items-center justify-between">
        <h2 className={cardTitle}>{t('budgetsFor', { month: fmt.monthName(month) })}</h2>
        <button
          type="button"
          className={quiet}
          onClick={() => setEditing('new')}
          data-testid="money-new-category"
        >
          <Plus />
          {t('category')}
        </button>
      </div>
      <TotalBudget key={data.budget} data={data} api={api} spent={m.expense} />
      <ul className="mt-2 flex flex-col">
        {planned.map((c) => {
          const s = budgetStatus(c.budget!, spent.get(c.id) ?? 0, month, data.today);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setEditing(c)}
                className="-mx-2 flex w-[calc(100%+16px)] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-hover"
                data-testid="money-budget-row"
                data-name={c.name}
              >
                <CategoryIcon category={c} />
                <span className="min-w-0 flex-1">
                  <span className="mb-1.5 flex items-baseline justify-between gap-2 text-[14px]">
                    <span className="truncate font-medium">{c.name}</span>
                    <span className="shrink-0 tabular-nums text-fg-muted">
                      {t('ofBudget', {
                        spent: fmt.money(s.spent),
                        budget: fmt.money(s.budget),
                      })}
                    </span>
                  </span>
                  <Progress
                    value={s.spent / s.budget}
                    color={colorVars(c.color).fg}
                    label={c.name}
                  />
                  <span className="mt-1.5 flex items-center gap-1 text-[12px] text-fg-muted">
                    {s.left < 0 && <TriangleAlert className="size-3.5 text-[var(--c-red)]" />}
                    {s.left < 0
                      ? t('overShort', { left: fmt.money(-s.left) })
                      : t('perDayShort', {
                          left: fmt.money(s.left),
                          day: fmt.money(s.perDay ?? 0),
                        })}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mb-2 mt-3 text-[12px] text-fg-muted">
        {t(planned.length ? 'withoutBudget' : 'budgetsEmpty')}
      </p>
      <div className="flex flex-wrap gap-1.5">{list.filter((c) => !c.budget).map(chip)}</div>
      {income.length > 0 && (
        <>
          <p className="mb-2 mt-4 text-[12px] text-fg-muted">{t('kinds.income')}</p>
          <div className="flex flex-wrap gap-1.5">{income.map(chip)}</div>
        </>
      )}
      {editing && (
        <CategoryDialog
          data={data}
          api={api}
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

/** Ein Budget für alles zusammen, direkt in der Zeile zu ändern */
function TotalBudget({ data, api, spent }: { data: MoneyDto; api: MoneyApi; spent: number }) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [text, setText] = useState(fmt.input(data.budget));
  const value = text.trim() ? parseAmount(text) : null;
  const save = () => {
    if (text.trim() && !(value && value > 0)) return setText(fmt.input(data.budget));
    if (value !== data.budget) api.profile({ budget: value });
  };
  const s = data.budget
    ? budgetStatus(data.budget, spent, data.today.slice(0, 7), data.today)
    : null;
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="rounded-xl bg-hover p-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="money-total-budget" className="min-w-0 text-[14px]">
          <span className="block font-medium">{t('totalBudget')}</span>
          <span className="block text-[12px] text-fg-muted">
            {s
              ? s.left < 0
                ? t('overShort', { left: fmt.money(-s.left) })
                : t('perDayShort', { left: fmt.money(s.left), day: fmt.money(s.perDay ?? 0) })
              : t('totalBudgetHint')}
          </span>
        </label>
        <span className="w-[130px] shrink-0">
          <AmountInput
            id="money-total-budget"
            value={text}
            onChange={setText}
            onBlur={save}
            symbol={fmt.symbol}
            placeholder={t('noBudgetShort')}
            data-testid="money-total-budget"
          />
        </span>
      </div>
      {s && (
        <div className="mt-3">
          <Progress value={s.spent / s.budget} color={GREEN} label={t('totalBudget')} thick />
        </div>
      )}
    </form>
  );
}

function Recurring({ data, api }: { data: MoneyDto; api: MoneyApi }) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [editing, setEditing] = useState<MoneyRecurringDto | 'new' | null>(null);
  const totals = recurringTotals(data.recurring);
  const when = (r: MoneyRecurringDto) => {
    if (!r.active) return t('paused');
    if (!r.nextDay) return t('ended');
    const days = dayDiff(data.today, r.nextDay);
    return days <= 14 ? t('inDays', { days }) : fmt.day(r.nextDay);
  };
  return (
    <section className={card} data-testid="money-recurring">
      <div className="mb-1 flex items-center justify-between">
        <h2 className={cardTitle}>{t('recurring')}</h2>
        {data.recurring.length > 0 && (
          <button
            type="button"
            className={quiet}
            onClick={() => setEditing('new')}
            data-testid="money-new-recurring"
          >
            <Plus />
            {t('add')}
          </button>
        )}
      </div>
      {data.recurring.length ? (
        <>
          <dl className="my-3 grid gap-2 sm:grid-cols-2">
            {(['expense', 'income'] as const).map((k) => (
              <div
                key={k}
                className="rounded-xl bg-hover px-3.5 py-3"
                data-testid={`money-fixed-${k}`}
              >
                <dt className="text-[12px] text-fg-muted">
                  {t(k === 'expense' ? 'fixedOut' : 'fixedIn')}
                </dt>
                <dd className="mt-0.5 text-[20px] font-semibold tabular-nums tracking-tight">
                  {fmt.money(totals.month[k])}
                  <span className="ml-1 text-[13px] font-normal tracking-normal text-fg-muted">
                    {t('perMonth')}
                  </span>
                </dd>
                <dd className="text-[12px] tabular-nums text-fg-muted">
                  {t('perYear', { amount: fmt.money(totals.year[k]) })}
                </dd>
              </div>
            ))}
          </dl>
          <ul>
            {data.recurring.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setEditing(r)}
                  className={cn(
                    '-mx-2 flex w-[calc(100%+16px)] items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-hover',
                    (!r.active || !r.nextDay) && 'opacity-60',
                  )}
                  data-testid="money-recurring-row"
                  data-name={r.name}
                >
                  <CategoryIcon category={byId(data.categories, r.categoryId)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px]">{r.name}</span>
                    <span className="block truncate text-[12px] text-fg-muted">
                      {t(`every.${r.unit}`, { n: r.every })} · {when(r)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 text-[15px] tabular-nums',
                      r.amount > 0 && 'font-medium text-[var(--c-green)]',
                    )}
                  >
                    {fmt.signed(r.amount)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <Repeat className="size-7 text-[var(--c-green)]" aria-hidden />
          <p className="max-w-[380px] text-balance text-[14px] text-fg-muted">
            {t('recurringEmpty')}
          </p>
          <button
            type="button"
            className={secondary}
            onClick={() => setEditing('new')}
            data-testid="money-new-recurring"
          >
            <Plus />
            {t('add')}
          </button>
        </div>
      )}
      {editing && (
        <RecurringDialog
          data={data}
          api={api}
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
