'use client';

import { parseAmount, type MoneyDto, type MoneyEntryDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ArrowRight, Delete, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { useIsTouch } from '@/lib/touch';
import { colorVars } from '../../school/use-school';
import { DateField } from '../../ui/date-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Sheet } from '../../ui/sheet';
import { Segmented } from '../charts/segmented';
import {
  AccountSelect,
  AmountInput,
  caption,
  CategoryIcon,
  defaultAccount,
  field,
  Labeled,
  primary,
  rememberAccount,
} from './parts';
import { useMoneyFormat, type MoneyApi } from './use-money';

type Kind = 'expense' | 'income' | 'transfer';

/** Buchung anlegen oder ändern: am Computer als Fenster, am Handy als Blatt mit Ziffernfeld */
export function EntryDialog({
  data,
  api,
  entry,
  onClose,
}: {
  data: MoneyDto;
  api: MoneyApi;
  entry: MoneyEntryDto | 'new' | 'transfer';
  onClose: () => void;
}) {
  const t = useTranslations('money');
  const touch = useIsTouch();
  const title = t(typeof entry === 'string' ? 'newEntry' : 'editEntry');
  const form = <EntryForm data={data} api={api} entry={entry} onClose={onClose} touch={touch} />;
  return touch ? (
    <Sheet open onClose={onClose} label={title} testId="money-entry-dialog">
      {form}
    </Sheet>
  ) : (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} className="top-[8vh]" data-testid="money-entry-dialog">
        {form}
      </DialogContent>
    </Dialog>
  );
}

function EntryForm({
  data,
  api,
  entry,
  onClose,
  touch,
}: {
  data: MoneyDto;
  api: MoneyApi;
  entry: MoneyEntryDto | 'new' | 'transfer';
  onClose: () => void;
  touch: boolean;
}) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const old = typeof entry === 'string' ? null : entry;
  const [kind, setKind] = useState<Kind>(
    old
      ? old.toAccountId
        ? 'transfer'
        : old.amount < 0
          ? 'expense'
          : 'income'
      : entry === 'transfer'
        ? 'transfer'
        : 'expense',
  );
  const [text, setText] = useState(old ? fmt.input(Math.abs(old.amount)) : '');
  const [categoryId, setCategory] = useState(old?.categoryId ?? null);
  const [accountId, setAccount] = useState(() => old?.accountId ?? defaultAccount(data));
  const [toAccountId, setTo] = useState(
    () =>
      old?.toAccountId ??
      data.accounts.find((a) => a.kind === 'savings' && !a.archived && a.id !== accountId)?.id ??
      data.accounts.find((a) => !a.archived && a.id !== accountId)?.id ??
      '',
  );
  const [day, setDay] = useState(old?.day ?? data.today);
  const [note, setNote] = useState(old?.note ?? '');
  const amount = parseAmount(text);
  const transfer = kind === 'transfer';
  const valid = !!amount && (!transfer || (!!toAccountId && toAccountId !== accountId));
  const several = data.accounts.filter((a) => !a.archived).length > 1 || transfer;

  const save = () => {
    if (!valid || api.busy) return;
    const cents = Math.abs(amount);
    const body = {
      accountId,
      toAccountId: transfer ? toAccountId : null,
      categoryId: transfer ? null : categoryId,
      amount: kind === 'income' ? cents : -cents,
      day,
      note: note.trim(),
    };
    if (!old) rememberAccount(accountId);
    api.save('entries', old?.id ?? null, body, onClose);
  };
  const remove = () =>
    old &&
    api.remove('entries', old.id, () => {
      onClose();
      const { id: _id, recurring: _recurring, ...body } = old;
      toast(t('entryDeleted'), {
        action: { label: t('undo'), onClick: () => api.save('entries', null, body) },
      });
    });

  return (
    <form
      method="post"
      className="flex flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {touch ? (
        <output
          className={cn(
            'block pt-1 text-center text-[44px] font-semibold leading-none tracking-tight tabular-nums',
            !text && 'text-fg-subtle',
          )}
          data-testid="money-pad-amount"
        >
          {kind === 'expense' ? '-' : kind === 'income' ? '+' : ''}
          {text || '0'} {fmt.symbol}
        </output>
      ) : (
        <AmountInput
          value={text}
          onChange={setText}
          symbol={fmt.symbol}
          autoFocus
          placeholder={fmt.input(0) || '0'}
          aria-label={t('amount')}
          className="!h-14 !pr-12 !text-[28px] font-semibold tracking-tight"
          data-testid="money-amount"
        />
      )}
      <Segmented
        value={kind}
        options={(['expense', 'income', 'transfer'] as const).map((k) => ({
          value: k,
          label: t(`kinds.${k}`),
        }))}
        onChange={(k) => {
          setKind(k);
          setCategory(null);
        }}
        label={t('kind')}
        testId="money-kind"
      />
      {!transfer && (
        <div
          className={cn(
            'gap-1.5',
            touch ? '-mx-3 flex overflow-x-auto px-3 pb-1' : 'grid grid-cols-5',
          )}
          role="group"
          aria-label={t('category')}
        >
          {data.categories
            .filter((c) => c.kind === kind)
            .map((c) => {
              const on = c.id === categoryId;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCategory(on ? null : c.id)}
                  className="flex w-[74px] shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[12px] transition-colors hover:bg-hover sm:w-auto"
                  style={
                    on
                      ? {
                          background: colorVars(c.color).bg,
                          boxShadow: `inset 0 0 0 1.5px ${colorVars(c.color).fg}`,
                        }
                      : {}
                  }
                  data-testid="money-category-pick"
                  data-name={c.name}
                >
                  <CategoryIcon category={c} size={34} />
                  <span className="w-full truncate text-center">{c.name}</span>
                </button>
              );
            })}
        </div>
      )}
      {transfer && (
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <Labeled label={t('from')}>
            <AccountSelect
              data={data}
              value={accountId}
              onChange={setAccount}
              label={t('from')}
              testId="money-account"
            />
          </Labeled>
          <ArrowRight className="mb-2.5 size-4 text-fg-subtle" aria-hidden />
          <Labeled label={t('to')}>
            <AccountSelect
              data={data}
              value={toAccountId}
              onChange={setTo}
              label={t('to')}
              testId="money-to-account"
            />
          </Labeled>
        </div>
      )}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder={t(transfer ? 'note' : 'notePlaceholder')}
        aria-label={t('note')}
        className={field}
        data-testid="money-note"
      />
      <div className={cn('grid gap-2', several && !transfer && 'grid-cols-2')}>
        <div>
          {!touch && <span className={caption}>{t('date')}</span>}
          <DateField
            value={day}
            onChange={setDay}
            aria-label={t('date')}
            className={field}
            data-testid="money-day"
          />
        </div>
        {several && !transfer && (
          <div>
            {!touch && <span className={caption}>{t('account')}</span>}
            <AccountSelect
              data={data}
              value={accountId}
              onChange={setAccount}
              label={t('account')}
              testId="money-account"
            />
          </div>
        )}
      </div>
      {touch && <Keypad value={text} onChange={setText} />}
      <div className="flex items-center gap-2">
        {old && (
          <button
            type="button"
            className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[14px] text-[var(--c-red)] hover:bg-hover touch:h-11"
            onClick={remove}
            data-testid="money-delete"
          >
            <Trash2 className="size-4" />
            {t('delete')}
          </button>
        )}
        <button
          type="submit"
          className={cn(primary, 'ml-auto', touch && '!h-12 flex-1 rounded-xl text-[16px]')}
          disabled={!valid || api.busy}
          data-testid="money-save"
        >
          {t('save')}
        </button>
      </div>
    </form>
  );
}

/** Großes Ziffernfeld, damit keine Tastatur aufspringt */
function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('money');
  const comma = useLocale() === 'en' ? '.' : ',';
  const press = (k: string) => {
    if (k === 'back') return onChange(value.slice(0, -1));
    if (k === comma) return value.includes(comma) ? undefined : onChange(`${value || '0'}${comma}`);
    const [whole, cents] = value.split(comma);
    if (cents !== undefined ? cents.length >= 2 : whole!.length >= 7) return;
    onChange(value === '0' ? k : value + k);
  };
  return (
    <div className="grid grid-cols-3 gap-1.5" data-testid="money-pad">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', comma, '0', 'back'].map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => press(k)}
          aria-label={k === 'back' ? t('backspace') : k}
          className="flex h-12 items-center justify-center rounded-xl bg-bg text-[22px] font-medium tabular-nums shadow-[var(--input-shadow)] active:bg-pressed"
          data-testid={`money-key-${k === comma ? 'comma' : k}`}
        >
          {k === 'back' ? <Delete className="size-5" /> : k}
        </button>
      ))}
    </div>
  );
}
