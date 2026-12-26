'use client';

import { goalReached, type MoneyDebtDto, type MoneyDto, type MoneyGoalDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Check, HandCoins, Pencil, PiggyBank, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageIcon } from '../../page/page-icon';
import { colorVars } from '../../school/use-school';
import { Confetti } from '../../ui/confetti';
import { IconButton } from '../../ui/icon-button';
import { DebtDialog, DepositDialog, GoalDialog } from './item-dialogs';
import { card, cardTitle, Progress, quiet, secondary } from './parts';
import { byId, useMoneyFormat, type MoneyApi } from './use-money';

/** Sparziele und offene Beträge mit anderen */
export function Save({ data, api }: { data: MoneyDto; api: MoneyApi }) {
  return (
    <div className="flex flex-col gap-7">
      <Goals data={data} api={api} />
      <Debts data={data} api={api} />
    </div>
  );
}

function Goals({ data, api }: { data: MoneyDto; api: MoneyApi }) {
  const t = useTranslations('money');
  const [editing, setEditing] = useState<MoneyGoalDto | 'new' | null>(null);
  const [paying, setPaying] = useState<MoneyGoalDto | null>(null);
  const [party, setParty] = useState(0);
  return (
    <section data-testid="money-goals">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">{t('goals')}</h2>
        {data.goals.length > 0 && (
          <button
            type="button"
            className={quiet}
            onClick={() => setEditing('new')}
            data-testid="money-new-goal"
          >
            <Plus />
            {t('newGoal')}
          </button>
        )}
      </div>
      {data.goals.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {data.goals.map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              data={data}
              onEdit={() => setEditing(g)}
              onPay={() => setPaying(g)}
            />
          ))}
        </div>
      ) : (
        <div className={cn(card, 'flex flex-col items-center gap-3 py-10 text-center')}>
          <span className="flex size-14 items-center justify-center rounded-2xl bg-[var(--cb-green)] text-[var(--c-green)]">
            <PiggyBank className="size-7" />
          </span>
          <p className="max-w-[360px] text-balance text-[14px] text-fg-muted">{t('goalsEmpty')}</p>
          <button
            type="button"
            className={secondary}
            onClick={() => setEditing('new')}
            data-testid="money-new-goal"
          >
            <Plus />
            {t('newGoal')}
          </button>
        </div>
      )}
      {editing && (
        <GoalDialog
          data={data}
          api={api}
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {paying && (
        <DepositDialog
          data={data}
          api={api}
          goal={paying}
          onClose={(reached) => {
            setPaying(null);
            if (reached) setParty(party + 1);
          }}
        />
      )}
      {party > 0 && <Confetti key={party} />}
    </section>
  );
}

function GoalCard({
  goal: g,
  data,
  onEdit,
  onPay,
}: {
  goal: MoneyGoalDto;
  data: MoneyDto;
  onEdit: () => void;
  onPay: () => void;
}) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const tint = colorVars(g.color);
  const share = g.saved / g.target;
  const done = share >= 1;
  const reached = goalReached(g, data.today);
  const image = g.icon?.type === 'file' ? `/api/files/${g.icon.fileId}` : null;
  return (
    <article
      className="jt-app-card flex flex-col overflow-hidden"
      style={{ ['--app' as string]: tint.fg }}
      data-testid="money-goal"
      data-name={g.name}
    >
      <div
        className="relative flex h-[104px] items-center justify-center"
        style={{ background: tint.bg }}
      >
        {image ? (
          <img src={image} alt="" className="absolute inset-0 size-full object-cover" />
        ) : g.icon ? (
          <PageIcon icon={g.icon} size={52} />
        ) : (
          <PiggyBank className="size-11" style={{ color: tint.fg }} aria-hidden />
        )}
        <IconButton
          className="absolute right-2 top-2 size-7 bg-bg-elevated shadow-sm"
          aria-label={t('editNamed', { name: g.name })}
          onClick={onEdit}
          data-testid="money-goal-edit"
        >
          <Pencil />
        </IconButton>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="truncate text-[15px] font-semibold">{g.name}</h3>
          <span className="shrink-0 text-[13px] tabular-nums text-fg-muted">
            {t('percent', { n: Math.floor(share * 100) })}
          </span>
        </div>
        <p className="mb-2 mt-1 text-[13px] tabular-nums text-fg-muted">
          {t.rich('savedOf', {
            saved: fmt.money(g.saved),
            target: fmt.money(g.target),
            b: (c) => <span className="text-[18px] font-semibold text-fg">{c}</span>,
          })}
        </p>
        <Progress value={Math.min(1, share)} color={tint.fg} label={g.name} thick />
        <div className="mt-auto flex items-end justify-between gap-3 pt-3">
          <p className="text-[12px] leading-snug text-fg-muted" data-testid="money-goal-when">
            {done
              ? t('goalDone')
              : reached
                ? t('goalWhen', { amount: fmt.money(g.monthly!), day: fmt.day(reached) })
                : t('goalNoRate', { amount: fmt.money(g.target - g.saved) })}
            {g.accountId && (
              <span className="block">
                {t('goalFollows', { name: byId(data.accounts, g.accountId)?.name ?? '' })}
              </span>
            )}
          </p>
          {!g.accountId && (
            <button
              type="button"
              className={cn(secondary, 'shrink-0')}
              onClick={onPay}
              data-testid="money-goal-pay"
            >
              <Plus />
              {t('putIn')}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function Debts({ data, api }: { data: MoneyDto; api: MoneyApi }) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [editing, setEditing] = useState<MoneyDebtDto | 'new' | null>(null);
  const people = new Map<string, MoneyDebtDto[]>();
  for (const d of data.debts) {
    const key = [...people.keys()].find((n) => n.toLowerCase() === d.person.toLowerCase());
    people.set(key ?? d.person, [...(people.get(key ?? d.person) ?? []), d]);
  }
  const sum = (list: MoneyDebtDto[]) =>
    list.filter((d) => !d.settled).reduce((n, d) => n + d.amount, 0);
  return (
    <section className={card} data-testid="money-debts">
      <div className="mb-1 flex items-center justify-between">
        <h2 className={cardTitle}>{t('debts')}</h2>
        <button
          type="button"
          className={quiet}
          onClick={() => setEditing('new')}
          data-testid="money-new-debt"
        >
          <Plus />
          {t('add')}
        </button>
      </div>
      {!people.size && (
        <p className="flex items-center gap-2 py-3 text-[14px] text-fg-muted">
          <HandCoins className="size-5 shrink-0 text-[var(--c-green)]" aria-hidden />
          {t('debtsEmpty')}
        </p>
      )}
      {[...people].map(([name, list]) => {
        const total = sum(list);
        return (
          <div key={name} className="mt-3" data-testid="money-person" data-name={name}>
            <div className="flex items-baseline justify-between gap-2 text-[14px]">
              <h3 className="truncate font-medium">{name}</h3>
              <span className="shrink-0 text-fg-muted" data-testid="money-person-total">
                {total
                  ? t(total > 0 ? 'getsTotal' : 'owesTotal', { amount: fmt.money(Math.abs(total)) })
                  : t('even')}
              </span>
            </div>
            <ul>
              {list.map((d) => (
                <li key={d.id} className="flex items-center gap-2.5" data-testid="money-debt">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={d.settled}
                    aria-label={t('settle', { amount: fmt.money(Math.abs(d.amount)), name })}
                    onClick={() => api.save('debts', d.id, { settled: !d.settled })}
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-transform active:scale-90 touch:size-7',
                      d.settled
                        ? 'border-[var(--c-green)] bg-[var(--c-green)]'
                        : 'border-border hover:bg-hover',
                    )}
                    data-testid="money-settle"
                  >
                    {d.settled && <Check className="size-3.5 text-white" strokeWidth={3} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(d)}
                    className={cn(
                      'flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left text-[14px] hover:bg-hover touch:min-h-11',
                      d.settled && 'text-fg-subtle line-through',
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {d.note || t(d.amount > 0 ? 'iGet' : 'iOwe')}
                    </span>
                    <span className="shrink-0 text-[12px] text-fg-muted">
                      {fmt.dayShort(d.day)}
                    </span>
                    <span className="shrink-0 tabular-nums">{fmt.signed(d.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {editing && (
        <DebtDialog
          data={data}
          api={api}
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
