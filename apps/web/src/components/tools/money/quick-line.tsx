'use client';

import { parseMoneyLine, type MoneyDto } from '@jotion/shared';
import { CornerDownLeft, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { DateField } from '../../ui/date-picker';
import { AccountSelect, CategorySelect, defaultAccount, primary, rememberAccount } from './parts';
import { byId, useMoneyFormat, type MoneyApi } from './use-money';

const chip =
  '!h-7 !w-auto !min-w-0 max-w-[180px] rounded-full border border-border bg-bg px-2.5 text-[13px] hover:bg-hover touch:!h-9';

/** Eine Zeile für alles: Darunter steht, was verstanden wurde, und lässt sich noch ändern */
export function QuickLine({ data, api }: { data: MoneyDto; api: MoneyApi }) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [text, setText] = useState('');
  /** Von Hand geänderte Angaben gewinnen gegen das Verstandene */
  const [own, setOwn] = useState<{ categoryId?: string | null; accountId?: string; day?: string }>(
    {},
  );
  const open = data.accounts.filter((a) => !a.archived);
  const line = parseMoneyLine(text, {
    today: data.today,
    categories: data.categories,
    accounts: open,
    learned: data.learned,
  });
  const day = own.day ?? line.day;
  const categoryId = own.categoryId === undefined ? line.categoryId : own.categoryId;
  const fallback = defaultAccount(data);
  const accountId =
    own.accountId ??
    line.accountId ??
    // "20 an Sparschwein" geht nicht vom Sparschwein ab
    (fallback === line.toAccountId ? open.find((a) => a.id !== fallback)?.id : fallback) ??
    '';
  const category = byId(data.categories, categoryId);
  // Eine von Hand gewählte Kategorie entscheidet auch über Ausgabe oder Einnahme
  const amount =
    line.amount !== null && own.categoryId && category
      ? Math.abs(line.amount) * (category.kind === 'income' ? 1 : -1)
      : line.amount;
  const ready = amount !== null && (line.kind === 'debt' || accountId !== line.toAccountId);

  const save = () => {
    if (!ready || api.busy) return;
    const part = line.kind === 'debt' ? 'debts' : 'entries';
    const body =
      line.kind === 'debt'
        ? { person: line.person!.slice(0, 80), amount, note: line.note, day }
        : {
            accountId,
            toAccountId: line.toAccountId,
            categoryId: line.toAccountId ? null : categoryId,
            amount,
            note: line.note.slice(0, 300),
            day,
          };
    api.save(part, null, body, (id) => {
      setText('');
      setOwn({});
      if (line.kind === 'entry') rememberAccount(accountId);
      toast(
        t(line.kind === 'debt' ? 'debtSaved' : 'booked', {
          amount: fmt.signed(amount),
          name: line.person ?? (line.note || category?.name || t(`kinds.${line.kind}`)),
        }),
        { action: { label: t('undo'), onClick: () => api.remove(part, id) } },
      );
    });
  };

  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="rounded-2xl border border-border bg-bg shadow-[var(--input-shadow)] transition-[border-color,box-shadow] focus-within:border-[var(--c-green)] focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--c-green)_16%,transparent)]"
      data-testid="money-quick"
    >
      <div className="flex items-center gap-2 pl-3.5 pr-2">
        <Plus className="size-5 shrink-0 text-[var(--c-green)]" aria-hidden />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('quickPlaceholder')}
          aria-label={t('quickLabel')}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={300}
          className="h-12 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-fg-subtle"
          data-testid="money-line"
        />
        {text.trim() && (
          <button
            type="submit"
            className={primary}
            disabled={!ready || api.busy}
            data-testid="money-line-save"
          >
            <CornerDownLeft />
            <span className="hidden sm:inline">{t('book')}</span>
          </button>
        )}
      </div>
      {text.trim() && (
        <div
          className="flex flex-wrap items-center gap-1.5 border-t border-border px-3 py-2 text-[13px]"
          data-testid="money-preview"
        >
          {amount === null ? (
            <span className="text-fg-muted">{t('needAmount')}</span>
          ) : (
            <>
              <strong className="px-1 text-[15px] tabular-nums" data-testid="money-preview-amount">
                {line.kind === 'entry' ? fmt.signed(amount) : fmt.money(Math.abs(amount))}
              </strong>
              {line.kind === 'debt' ? (
                <span data-testid="money-preview-debt">
                  {t(amount > 0 ? 'owesYou' : 'youOwe', { name: line.person! })}
                </span>
              ) : line.kind === 'transfer' ? (
                <span className="flex items-center gap-1.5">
                  <AccountSelect
                    data={data}
                    value={accountId}
                    onChange={(v) => setOwn({ ...own, accountId: v })}
                    label={t('from')}
                    className={chip}
                    testId="money-preview-account"
                  />
                  → {byId(data.accounts, line.toAccountId)?.name}
                </span>
              ) : (
                <>
                  <CategorySelect
                    data={data}
                    value={categoryId}
                    onChange={(v) => setOwn({ ...own, categoryId: v })}
                    className={chip}
                    testId="money-preview-category"
                  />
                  <AccountSelect
                    data={data}
                    value={accountId}
                    onChange={(v) => setOwn({ ...own, accountId: v })}
                    label={t('account')}
                    className={chip}
                    testId="money-preview-account"
                  />
                </>
              )}
              <DateField
                value={day}
                onChange={(v) => setOwn({ ...own, day: v })}
                aria-label={t('date')}
                className={chip}
                data-testid="money-preview-day"
              />
              {line.note && <span className="truncate px-1 text-fg-muted">{line.note}</span>}
            </>
          )}
        </div>
      )}
    </form>
  );
}
