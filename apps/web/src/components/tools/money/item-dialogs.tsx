'use client';

import {
  MONEY_ACCOUNT_KINDS,
  MONEY_COLORS,
  parseAmount,
  type MoneyAccountDto,
  type MoneyCategoryDto,
  type MoneyColor,
  type MoneyDebtDto,
  type MoneyDto,
  type MoneyGoalDto,
  type MoneyKind,
  type MoneyRecurringDto,
  type MoneyUnit,
  type PageIcon as PageIconValue,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { SmilePlus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { IconPicker } from '../../page/icon-picker';
import { PageIcon } from '../../page/page-icon';
import { DateField } from '../../ui/date-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Select } from '../../ui/select';
import { Segmented } from '../charts/segmented';
import {
  AccountSelect,
  AmountInput,
  caption,
  CategorySelect,
  defaultAccount,
  field,
  Labeled,
  primary,
} from './parts';
import { useMoneyFormat, type MoneyApi } from './use-money';

interface Props<T> {
  data: MoneyDto;
  api: MoneyApi;
  item: T | null;
  onClose: () => void;
}

/** Gemeinsamer Rahmen: Titel, Felder, Löschen links und Speichern rechts */
function ItemDialog({
  title,
  valid,
  busy,
  onSave,
  onDelete,
  onClose,
  children,
  extra,
}: {
  title: string;
  valid: boolean;
  busy: boolean;
  onSave: () => void;
  onDelete?: () => void;
  onClose: () => void;
  children: ReactNode;
  extra?: ReactNode;
}) {
  const t = useTranslations('money');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={title}
        className="top-[7vh] max-h-[88dvh] overflow-y-auto"
        data-testid="money-dialog"
      >
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && !busy) onSave();
          }}
        >
          {children}
          <div className="flex items-center gap-2">
            {onDelete && (
              <button
                type="button"
                className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[14px] text-[var(--c-red)] hover:bg-hover touch:h-10"
                onClick={onDelete}
                data-testid="money-item-delete"
              >
                <Trash2 className="size-4" />
                {t('delete')}
              </button>
            )}
            {extra}
            <button
              type="submit"
              className={cn(primary, 'ml-auto')}
              disabled={!valid || busy}
              data-testid="money-item-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ColorPicker({
  value,
  onChange,
}: {
  value: MoneyColor;
  onChange: (c: MoneyColor) => void;
}) {
  const t = useTranslations('money');
  return (
    <fieldset>
      <legend className={caption}>{t('color')}</legend>
      <div className="flex flex-wrap gap-2">
        {MONEY_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={c === value}
            aria-label={t(`colors.${c}`)}
            onClick={() => onChange(c)}
            className={cn(
              'size-7 rounded-full touch:size-8',
              c === value && 'ring-2 ring-fg ring-offset-2 ring-offset-[var(--bg-elevated)]',
            )}
            style={{ background: `var(--c-${c})` }}
          />
        ))}
      </div>
    </fieldset>
  );
}

function NameField({
  ws,
  name,
  setName,
  icon,
  setIcon,
  placeholder,
}: {
  ws: string;
  name: string;
  setName: (v: string) => void;
  icon?: PageIconValue | null;
  setIcon?: (v: PageIconValue | null) => void;
  placeholder: string;
}) {
  const t = useTranslations('money');
  return (
    <div className="flex items-center gap-2">
      {setIcon && (
        <IconPicker workspaceId={ws} hasIcon={!!icon} onSelect={setIcon}>
          <button
            type="button"
            aria-label={t('icon')}
            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border hover:bg-hover touch:size-11"
          >
            {icon ? (
              <PageIcon icon={icon} size={20} />
            ) : (
              <SmilePlus className="size-4 text-fg-subtle" />
            )}
          </button>
        </IconPicker>
      )}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
        autoFocus
        placeholder={placeholder}
        aria-label={t('name')}
        className={field}
        data-testid="money-item-name"
      />
    </div>
  );
}

/** Leeres Feld ist null, Unlesbares undefined */
const optional = (text: string): number | null | undefined => {
  if (!text.trim()) return null;
  const v = parseAmount(text);
  return v && v > 0 ? v : undefined;
};

export function AccountDialog({ data, api, item, onClose }: Props<MoneyAccountDto>) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [name, setName] = useState(item?.name ?? '');
  const [kind, setKind] = useState(item?.kind ?? 'bank');
  const [color, setColor] = useState<MoneyColor>(item?.color ?? 'blue');
  const [text, setText] = useState(item ? fmt.input(item.balance) : '');
  const typed = text.trim() ? parseAmount(text) : 0;
  return (
    <ItemDialog
      title={t(item ? 'editAccount' : 'newAccount')}
      valid={!!name.trim() && typed !== null}
      busy={api.busy}
      onClose={onClose}
      onSave={() => {
        const balance = typed!;
        api.save(
          'accounts',
          item?.id ?? null,
          { name, kind, color, ...(balance !== item?.balance && { balance }) },
          onClose,
        );
      }}
      onDelete={item && !item.used ? () => api.remove('accounts', item.id, onClose) : undefined}
      extra={
        item?.used && (
          <button
            type="button"
            className="h-8 rounded-md px-2 text-[14px] text-fg-muted hover:bg-hover touch:h-10"
            onClick={() => api.save('accounts', item.id, { archived: !item.archived }, onClose)}
            data-testid="money-archive"
          >
            {t(item.archived ? 'unarchive' : 'archive')}
          </button>
        )
      }
    >
      <NameField ws={api.ws} name={name} setName={setName} placeholder={t('accountPlaceholder')} />
      <Segmented
        value={kind}
        options={MONEY_ACCOUNT_KINDS.map((k) => ({ value: k, label: t(`accountKinds.${k}`) }))}
        onChange={setKind}
        label={t('kind')}
        testId="money-account-kind"
      />
      <Labeled label={t('balanceToday')}>
        <AmountInput
          value={text}
          onChange={setText}
          symbol={fmt.symbol}
          placeholder="0"
          data-testid="money-balance"
        />
        {item && <span className="mt-1 block text-[12px] text-fg-subtle">{t('balanceHint')}</span>}
      </Labeled>
      <ColorPicker value={color} onChange={setColor} />
    </ItemDialog>
  );
}

export function CategoryDialog({ data, api, item, onClose }: Props<MoneyCategoryDto>) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [name, setName] = useState(item?.name ?? '');
  const [icon, setIcon] = useState<PageIconValue | null>(item?.icon ?? null);
  const [color, setColor] = useState<MoneyColor>(item?.color ?? 'purple');
  const [kind, setKind] = useState<MoneyKind>(item?.kind ?? 'expense');
  const [text, setText] = useState(fmt.input(item?.budget));
  const budget = optional(text);
  return (
    <ItemDialog
      title={t(item ? 'editCategory' : 'newCategory')}
      valid={!!name.trim() && budget !== undefined}
      busy={api.busy}
      onClose={onClose}
      onSave={() =>
        api.save(
          'categories',
          item?.id ?? null,
          { name, icon, color, kind, budget: kind === 'expense' ? budget : null },
          onClose,
        )
      }
      onDelete={
        item
          ? () =>
              window.confirm(t('categoryConfirm', { name: item.name })) &&
              api.remove('categories', item.id, onClose)
          : undefined
      }
    >
      <NameField
        ws={api.ws}
        name={name}
        setName={setName}
        icon={icon}
        setIcon={setIcon}
        placeholder={t('categoryPlaceholder')}
      />
      <Segmented
        value={kind}
        options={(['expense', 'income'] as const).map((k) => ({
          value: k,
          label: t(`kinds.${k}`),
        }))}
        onChange={setKind}
        label={t('kind')}
        testId="money-category-kind"
      />
      {kind === 'expense' && (
        <Labeled label={t('budgetPerMonth')}>
          <AmountInput
            value={text}
            onChange={setText}
            symbol={fmt.symbol}
            placeholder={t('noBudget')}
            data-testid="money-budget"
          />
        </Labeled>
      )}
      <ColorPicker value={color} onChange={setColor} />
    </ItemDialog>
  );
}

export function RecurringDialog({ data, api, item, onClose }: Props<MoneyRecurringDto>) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [name, setName] = useState(item?.name ?? '');
  const [kind, setKind] = useState<MoneyKind>(item && item.amount > 0 ? 'income' : 'expense');
  const [text, setText] = useState(fmt.input(item && Math.abs(item.amount)));
  const [unit, setUnit] = useState(item?.unit ?? 'month');
  const [every, setEvery] = useState(item?.every ?? 1);
  const [startDay, setStart] = useState(item?.startDay ?? data.today);
  const [endDay, setEnd] = useState(item?.endDay ?? '');
  const [categoryId, setCategory] = useState(item?.categoryId ?? null);
  const [accountId, setAccount] = useState(() => item?.accountId ?? defaultAccount(data));
  const amount = parseAmount(text);
  return (
    <ItemDialog
      title={t(item ? 'editRecurring' : 'newRecurring')}
      valid={!!name.trim() && !!amount}
      busy={api.busy}
      onClose={onClose}
      onSave={() =>
        api.save(
          'recurring',
          item?.id ?? null,
          {
            name,
            amount: Math.abs(amount!) * (kind === 'income' ? 1 : -1),
            unit,
            every,
            startDay,
            endDay: endDay || null,
            categoryId,
            accountId,
          },
          onClose,
        )
      }
      onDelete={item ? () => api.remove('recurring', item.id, onClose) : undefined}
      extra={
        item && (
          <button
            type="button"
            className="h-8 rounded-md px-2 text-[14px] text-fg-muted hover:bg-hover touch:h-10"
            onClick={() => api.save('recurring', item.id, { active: !item.active }, onClose)}
            data-testid="money-pause"
          >
            {t(item.active ? 'pause' : 'resume')}
          </button>
        )
      }
    >
      <Segmented
        value={kind}
        options={(['expense', 'income'] as const).map((k) => ({
          value: k,
          label: t(`kinds.${k}`),
        }))}
        onChange={(k) => {
          setKind(k);
          setCategory(null);
        }}
        label={t('kind')}
        testId="money-recurring-kind"
      />
      <div className="grid grid-cols-[1fr_130px] gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          autoFocus
          placeholder={t(kind === 'income' ? 'recurringIncome' : 'recurringExpense')}
          aria-label={t('name')}
          className={field}
          data-testid="money-item-name"
        />
        <AmountInput
          value={text}
          onChange={setText}
          symbol={fmt.symbol}
          placeholder="0"
          aria-label={t('amount')}
          data-testid="money-item-amount"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Labeled label={t('rhythm')}>
          <Select
            value={`${every}-${unit}`}
            onChange={(e) => {
              const [n, u] = e.target.value.split('-');
              setEvery(Number(n));
              setUnit(u as typeof unit);
            }}
            className={field}
            aria-label={t('rhythm')}
            data-testid="money-rhythm"
          >
            {[
              ...new Set([
                '1-week',
                '2-week',
                '1-month',
                '3-month',
                '6-month',
                '1-year',
                `${every}-${unit}`,
              ]),
            ].map((v) => {
              const [n, u] = v.split('-') as [string, MoneyUnit];
              return (
                <option key={v} value={v}>
                  {t(`every.${u}`, { n: Number(n) })}
                </option>
              );
            })}
          </Select>
        </Labeled>
        <div>
          <span className={caption}>{t('firstDay')}</span>
          <DateField
            value={startDay}
            onChange={setStart}
            aria-label={t('firstDay')}
            className={field}
            data-testid="money-start"
          />
        </div>
        <Labeled label={t('category')}>
          <CategorySelect
            data={data}
            value={categoryId}
            onChange={setCategory}
            kind={kind}
            testId="money-item-category"
          />
        </Labeled>
        <Labeled label={t('account')}>
          <AccountSelect
            data={data}
            value={accountId}
            onChange={setAccount}
            label={t('account')}
            testId="money-item-account"
          />
        </Labeled>
        <div>
          <span className={caption}>{t('endDay')}</span>
          <DateField
            value={endDay}
            onChange={setEnd}
            placeholder={t('noEnd')}
            aria-label={t('endDay')}
            className={field}
          />
        </div>
        {endDay && (
          <button
            type="button"
            className="h-9 self-end justify-self-start rounded-md px-2 text-[13px] text-fg-muted hover:bg-hover touch:h-11"
            onClick={() => setEnd('')}
          >
            {t('noEnd')}
          </button>
        )}
      </div>
      <p className="text-[12px] text-fg-subtle">{t('recurringHint')}</p>
    </ItemDialog>
  );
}

export function GoalDialog({ data, api, item, onClose }: Props<MoneyGoalDto>) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [name, setName] = useState(item?.name ?? '');
  const [icon, setIcon] = useState<PageIconValue | null>(item?.icon ?? null);
  const [color, setColor] = useState<MoneyColor>(item?.color ?? 'green');
  const [target, setTarget] = useState(fmt.input(item?.target));
  const [monthly, setMonthly] = useState(fmt.input(item?.monthly));
  const [accountId, setAccount] = useState(item?.accountId ?? '');
  const goal = optional(target);
  const rate = optional(monthly);
  const taken = new Set(data.goals.filter((g) => g.id !== item?.id).map((g) => g.accountId));
  return (
    <ItemDialog
      title={t(item ? 'editGoal' : 'newGoal')}
      valid={!!name.trim() && !!goal && rate !== undefined}
      busy={api.busy}
      onClose={onClose}
      onSave={() =>
        api.save(
          'goals',
          item?.id ?? null,
          { name, icon, color, target: goal, monthly: rate, accountId: accountId || null },
          onClose,
        )
      }
      onDelete={
        item
          ? () =>
              window.confirm(t('goalConfirm', { name: item.name })) &&
              api.remove('goals', item.id, onClose)
          : undefined
      }
    >
      <NameField
        ws={api.ws}
        name={name}
        setName={setName}
        icon={icon}
        setIcon={setIcon}
        placeholder={t('goalPlaceholder')}
      />
      <div className="grid grid-cols-2 gap-3">
        <Labeled label={t('target')}>
          <AmountInput
            value={target}
            onChange={setTarget}
            symbol={fmt.symbol}
            placeholder="0"
            data-testid="money-target"
          />
        </Labeled>
        <Labeled label={t('monthly')}>
          <AmountInput
            value={monthly}
            onChange={setMonthly}
            symbol={fmt.symbol}
            placeholder="0"
            data-testid="money-monthly"
          />
        </Labeled>
      </div>
      <Labeled label={t('goalAccount')}>
        <Select
          value={accountId}
          onChange={(e) => setAccount(e.target.value)}
          className={field}
          aria-label={t('goalAccount')}
          data-testid="money-goal-account"
        >
          <option value="">{t('goalManual')}</option>
          {data.accounts
            .filter((a) => !taken.has(a.id) && (!a.archived || a.id === accountId))
            .map((a) => (
              <option key={a.id} value={a.id}>
                {t('goalFollows', { name: a.name })}
              </option>
            ))}
        </Select>
      </Labeled>
      <ColorPicker value={color} onChange={setColor} />
    </ItemDialog>
  );
}

export function DepositDialog({
  data,
  api,
  goal,
  onClose,
}: {
  data: MoneyDto;
  api: MoneyApi;
  goal: MoneyGoalDto;
  onClose: (reached: boolean) => void;
}) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [way, setWay] = useState<'in' | 'out'>('in');
  const [text, setText] = useState(fmt.input(goal.monthly));
  const amount = Math.abs(parseAmount(text) ?? 0);
  const saved = goal.saved + (way === 'in' ? amount : -amount);
  return (
    <ItemDialog
      title={goal.name}
      valid={amount > 0}
      busy={api.busy}
      onClose={() => onClose(false)}
      onSave={() =>
        api.deposit(goal.id, way === 'in' ? amount : -amount, () =>
          onClose(goal.saved < goal.target && saved >= goal.target),
        )
      }
    >
      <Segmented
        value={way}
        options={[
          { value: 'in', label: t('putIn') },
          { value: 'out', label: t('takeOut') },
        ]}
        onChange={setWay}
        label={t('kind')}
        testId="money-way"
      />
      <AmountInput
        value={text}
        onChange={setText}
        symbol={fmt.symbol}
        autoFocus
        aria-label={t('amount')}
        className="!h-14 !pr-12 !text-[28px] font-semibold tracking-tight"
        data-testid="money-item-amount"
      />
      <p className="text-[13px] text-fg-muted">
        {t('savedAfter', { amount: fmt.money(Math.max(0, saved)), target: fmt.money(goal.target) })}
      </p>
    </ItemDialog>
  );
}

export function DebtDialog({ data, api, item, onClose }: Props<MoneyDebtDto>) {
  const t = useTranslations('money');
  const fmt = useMoneyFormat(data.currency);
  const [way, setWay] = useState<'get' | 'owe'>(item && item.amount < 0 ? 'owe' : 'get');
  const [person, setPerson] = useState(item?.person ?? '');
  const [text, setText] = useState(fmt.input(item && Math.abs(item.amount)));
  const [note, setNote] = useState(item?.note ?? '');
  const [day, setDay] = useState(item?.day ?? data.today);
  const amount = Math.abs(parseAmount(text) ?? 0);
  const names = [...new Set(data.debts.map((d) => d.person))];
  return (
    <ItemDialog
      title={t(item ? 'editDebt' : 'newDebt')}
      valid={!!person.trim() && amount > 0}
      busy={api.busy}
      onClose={onClose}
      onSave={() =>
        api.save(
          'debts',
          item?.id ?? null,
          { person, amount: way === 'get' ? amount : -amount, note, day },
          onClose,
        )
      }
      onDelete={item ? () => api.remove('debts', item.id, onClose) : undefined}
    >
      <Segmented
        value={way}
        options={[
          { value: 'get', label: t('iGet') },
          { value: 'owe', label: t('iOwe') },
        ]}
        onChange={setWay}
        label={t('kind')}
        testId="money-debt-way"
      />
      <div className="grid grid-cols-[1fr_130px] gap-2">
        <input
          value={person}
          onChange={(e) => setPerson(e.target.value)}
          maxLength={80}
          autoFocus
          list="money-people"
          placeholder={t('person')}
          aria-label={t('person')}
          className={field}
          data-testid="money-item-name"
        />
        <datalist id="money-people">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <AmountInput
          value={text}
          onChange={setText}
          symbol={fmt.symbol}
          placeholder="0"
          aria-label={t('amount')}
          data-testid="money-item-amount"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          placeholder={t('what')}
          aria-label={t('note')}
          className={field}
        />
        <DateField value={day} onChange={setDay} aria-label={t('date')} className={field} />
      </div>
    </ItemDialog>
  );
}
