'use client';

import {
  monthEnd,
  moneyMonth,
  moneyYear,
  shiftMonth,
  type MoneyDto,
  type MoneyEntryDto,
} from '@jotion/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { colorVars } from '../../school/use-school';
import { IconButton } from '../../ui/icon-button';
import { Bars } from '../charts/bars';
import { Segmented } from '../charts/segmented';
import { EntryList, MonthNav } from './overview';
import { PaceChart } from './pace-chart';
import { card, cardTitle, CategoryIcon } from './parts';
import {
  byId,
  GREEN,
  useEntries,
  useMoneyFormat,
  type MoneyApi,
  type MoneyFormat,
} from './use-money';

/** Auswertung eines Monats oder eines Jahres */
export function Stats({
  data,
  api,
  month,
  setMonth,
  onEdit,
}: {
  data: MoneyDto;
  api: MoneyApi;
  month: string;
  setMonth: (m: string) => void;
  onEdit: (e: MoneyEntryDto) => void;
}) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [span, setSpan] = useState<'month' | 'year'>('month');
  const year = month.slice(0, 4);
  const now = data.today.slice(0, 7);
  return (
    <div data-testid="money-stats">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={span}
          options={[
            { value: 'month', label: t('month') },
            { value: 'year', label: t('year') },
          ]}
          onChange={setSpan}
          label={t('period')}
          testId="money-span"
        />
        {span === 'month' ? (
          <MonthNav month={month} today={data.today} label={fmt.month(month)} onChange={setMonth} />
        ) : (
          <div className="flex items-center gap-0.5">
            <IconButton
              className="size-7"
              aria-label={t('previousYear')}
              onClick={() => setMonth(shiftMonth(month, -12))}
            >
              <ChevronLeft />
            </IconButton>
            <span className="min-w-[60px] text-center text-[14px] font-medium tabular-nums">
              {year}
            </span>
            <IconButton
              className="size-7"
              aria-label={t('nextYear')}
              disabled={year >= now.slice(0, 4)}
              onClick={() => {
                const next = shiftMonth(month, 12);
                setMonth(next > now ? now : next);
              }}
            >
              <ChevronRight />
            </IconButton>
          </div>
        )}
      </div>
      {span === 'month' ? (
        <Month data={data} api={api} month={month} fmt={fmt} onEdit={onEdit} />
      ) : (
        <Year
          data={data}
          api={api}
          year={year}
          fmt={fmt}
          onMonth={(m) => {
            setMonth(m);
            setSpan('month');
          }}
        />
      )}
    </div>
  );
}

function Tiles({ list }: { list: { label: string; value: string; note?: string; id: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {list.map((x) => (
        <div
          key={x.id}
          className="rounded-2xl bg-[color-mix(in_srgb,var(--c-green)_7%,transparent)] p-4 first:col-span-2 sm:first:col-span-1"
          data-testid={`money-stat-${x.id}`}
        >
          <dt className="text-[13px] text-fg-muted">{x.label}</dt>
          <dd className="mt-1 text-[22px] font-semibold tabular-nums tracking-tight">{x.value}</dd>
          {x.note && <dd className="mt-0.5 text-[12px] text-fg-muted">{x.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Month({
  data,
  api,
  month,
  fmt,
  onEdit,
}: {
  data: MoneyDto;
  api: MoneyApi;
  month: string;
  fmt: MoneyFormat;
  onEdit: (e: MoneyEntryDto) => void;
}) {
  const t = useTranslations('money');
  const before = shiftMonth(month, -1);
  const entries = useEntries(api.ws, `${before}-01`, monthEnd(month));
  if (!entries) return null;
  const m = moneyMonth(entries, data, month, data.today);
  const diff = m.expense - m.before;
  const running = month === data.today.slice(0, 7);
  const versus = t(running ? 'sameTime' : 'wholeMonth', { month: fmt.monthName(before) });
  const compare = !m.before
    ? undefined
    : diff === 0
      ? t('sameAs', { when: versus })
      : t(diff > 0 ? 'moreThan' : 'lessThan', { amount: fmt.money(Math.abs(diff)), when: versus });
  return (
    <>
      <Tiles
        list={[
          { id: 'expense', label: t('expenses'), value: fmt.money(m.expense), note: compare },
          { id: 'income', label: t('incomes'), value: fmt.money(m.income) },
          { id: 'net', label: t('net'), value: fmt.signed(m.income - m.expense) },
        ]}
      />
      {m.expense > 0 || m.previous.expense > 0 ? (
        <>
          <section className={`${card} mt-3`}>
            <h2 className={`${cardTitle} mb-3`}>{t('pace')}</h2>
            <PaceChart
              curve={m.curve}
              previous={m.previousCurve}
              budget={m.budget?.budget ?? null}
              month={month}
              before={before}
              fmt={fmt}
              height={220}
            />
          </section>
          <div className="mt-3 grid items-start gap-3 md:grid-cols-2">
            <CategoryBars
              data={data}
              fmt={fmt}
              rows={m.categories.map((c) => ({
                ...c,
                note: c.before
                  ? t('beforeAmount', { month: fmt.monthName(before), amount: fmt.money(c.before) })
                  : undefined,
              }))}
              total={m.expense}
            />
            <section className={card} data-testid="money-largest">
              <h2 className={`${cardTitle} mb-1`}>{t('largest')}</h2>
              <EntryList entries={m.largest} data={data} onEdit={onEdit} flat />
            </section>
          </div>
        </>
      ) : (
        <p className="py-16 text-center text-[14px] text-fg-muted">{t('noEntries')}</p>
      )}
    </>
  );
}

/** Kategorien der Größe nach; Name und Betrag stehen dabei, die Farbe ist nur Zugabe */
function CategoryBars({
  data,
  fmt,
  rows,
  total,
}: {
  data: MoneyDto;
  fmt: MoneyFormat;
  rows: { id: string | null; expense: number; note?: string }[];
  total: number;
}) {
  const t = useTranslations('money');
  const max = Math.max(1, ...rows.map((r) => r.expense));
  return (
    <section className={card} data-testid="money-categories">
      <h2 className={`${cardTitle} mb-3`}>{t('categories')}</h2>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const c = byId(data.categories, r.id);
          return (
            <li key={r.id ?? 'none'} className="flex items-center gap-3" title={r.note}>
              <CategoryIcon category={c} size={30} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2 text-[14px]">
                  <span className="truncate">{c?.name ?? t('noCategory')}</span>
                  <span className="shrink-0 tabular-nums">
                    {fmt.money(r.expense)}
                    <span className="ml-1.5 inline-block w-9 text-right text-[12px] text-fg-muted">
                      {total > 0 && r.expense > 0
                        ? t('percent', { n: Math.round((r.expense / total) * 100) })
                        : ''}
                    </span>
                  </span>
                </span>
                <span
                  className="mt-1 block h-1.5 rounded-r transition-[width] duration-500 motion-reduce:transition-none"
                  style={{
                    width: `${Math.max(0, r.expense / max) * 100}%`,
                    background: colorVars(c?.color).fg,
                  }}
                />
                {r.note && <span className="mt-1 block text-[12px] text-fg-muted">{r.note}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Year({
  data,
  api,
  year,
  fmt,
  onMonth,
}: {
  data: MoneyDto;
  api: MoneyApi;
  year: string;
  fmt: MoneyFormat;
  onMonth: (m: string) => void;
}) {
  const t = useTranslations('money');
  const entries = useEntries(api.ws, `${year}-01-01`, `${year}-12-31`);
  if (!entries) return null;
  const y = moneyYear(entries, data.categories, year);
  const now = data.today.slice(0, 7);
  const active = y.months.filter((m) => m.expense || m.income);
  const past = active.filter((m) => m.month <= now);
  return (
    <>
      <Tiles
        list={[
          {
            id: 'expense',
            label: t('expenses'),
            value: fmt.money(y.expense),
            note: past.length
              ? t('average', { amount: fmt.money(Math.round(y.expense / past.length)) })
              : undefined,
          },
          { id: 'income', label: t('incomes'), value: fmt.money(y.income) },
          { id: 'net', label: t('net'), value: fmt.signed(y.income - y.expense) },
        ]}
      />
      {active.length ? (
        <div className="mt-3 grid items-start gap-3 md:grid-cols-2">
          <section className={card} data-testid="money-year">
            <h2 className={`${cardTitle} mb-4`}>{t('byMonth')}</h2>
            <Bars
              bars={y.months.map((m) => ({
                key: m.month,
                label: fmt.monthShort(m.month).slice(0, 1),
                value: Math.max(0, m.expense),
                title: t('monthBar', {
                  month: fmt.month(m.month),
                  expense: fmt.money(m.expense),
                  income: fmt.money(m.income),
                }),
              }))}
              color={GREEN}
              height={150}
              highlight={(b) => b.key === now || !year.startsWith(now.slice(0, 4))}
              label={t('byMonth')}
            />
            <table className="mt-4 w-full text-[13px] tabular-nums">
              <thead>
                <tr className="text-right text-[12px] text-fg-muted">
                  <th className="pb-1 text-left font-normal">{t('month')}</th>
                  <th className="pb-1 font-normal">{t('expenses')}</th>
                  <th className="pb-1 font-normal">{t('incomes')}</th>
                </tr>
              </thead>
              <tbody>
                {active.map((m) => (
                  <tr key={m.month} className="border-t border-border text-right">
                    <td className="py-1 text-left">
                      {m.month <= now ? (
                        <button
                          type="button"
                          className="rounded px-1 py-0.5 text-accent hover:bg-hover touch:py-2"
                          onClick={() => onMonth(m.month)}
                          data-testid="money-year-month"
                        >
                          {fmt.monthName(m.month)}
                        </button>
                      ) : (
                        <span className="px-1">{fmt.monthName(m.month)}</span>
                      )}
                    </td>
                    <td className="py-1">{fmt.money(m.expense)}</td>
                    <td className="py-1">{fmt.money(m.income)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <CategoryBars data={data} fmt={fmt} rows={y.categories} total={y.expense} />
        </div>
      ) : (
        <p className="py-16 text-center text-[14px] text-fg-muted">{t('noEntriesYear')}</p>
      )}
    </>
  );
}
