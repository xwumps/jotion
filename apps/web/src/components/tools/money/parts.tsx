'use client';

import { type MoneyAccountKind, type MoneyCategoryDto, type MoneyDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ArrowLeftRight, CircleDashed, Landmark, PiggyBank, Wallet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { PageIcon } from '../../page/page-icon';
import { colorVars } from '../../school/use-school';
import { inputClass } from '../../ui/field';
import { Select } from '../../ui/select';

export const card = 'rounded-2xl border border-border bg-bg p-4 sm:p-5';
export const cardTitle = 'text-[14px] font-semibold';
export const caption = 'mb-1.5 block text-[12px] font-medium text-fg-muted';
export const primary =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-10 [&_svg]:size-4';
export const secondary =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-[14px] hover:bg-hover disabled:opacity-50 touch:h-10 [&_svg]:size-4';
export const field = `${inputClass} touch:h-11 touch:text-[16px]`;
/** Leiser Knopf in einer Kartenüberschrift */
export const quiet =
  'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[13px] text-fg-muted hover:bg-hover touch:h-9 [&_svg]:size-3.5';

export const ACCOUNT_ICONS = { cash: Wallet, bank: Landmark, savings: PiggyBank } satisfies Record<
  MoneyAccountKind,
  unknown
>;

/** Symbol einer Kategorie auf ihrer Farbe; ohne Kategorie ein neutraler Kreis */
export function CategoryIcon({
  category,
  transfer,
  size = 36,
}: {
  category?: MoneyCategoryDto;
  transfer?: boolean;
  size?: number;
}) {
  const tint = colorVars(category?.color);
  const Fallback = transfer ? ArrowLeftRight : CircleDashed;
  return (
    <span
      className="flex shrink-0 items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        background: tint.bg,
        color: tint.fg,
      }}
      aria-hidden
    >
      {category?.icon ? (
        <PageIcon icon={category.icon} size={size * 0.55} />
      ) : (
        <Fallback style={{ width: size * 0.5, height: size * 0.5 }} />
      )}
    </span>
  );
}

/** Fortschritt; über 100 % wird er rot, die Zahl daneben sagt es noch einmal */
export function Progress({
  value,
  color,
  label,
  thick,
}: {
  value: number;
  color: string;
  label: string;
  thick?: boolean;
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(value * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('overflow-hidden rounded-full bg-active', thick ? 'h-2.5' : 'h-1.5')}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none"
        style={{
          width: `${Math.min(1, Math.max(0, value)) * 100}%`,
          background: value > 1 ? 'var(--c-red)' : color,
        }}
      />
    </div>
  );
}

export function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={caption}>{label}</span>
      {children}
    </label>
  );
}

/** Feld für einen Betrag; geprüft wird beim Speichern mit parseAmount */
export function AmountInput({
  value,
  onChange,
  symbol,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  value: string;
  onChange: (v: string) => void;
  symbol: string;
}) {
  return (
    <span className="relative block">
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        autoComplete="off"
        className={cn(field, 'pr-10 text-right tabular-nums', className)}
        {...props}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[14px] text-fg-subtle">
        {symbol}
      </span>
    </span>
  );
}

export function AccountSelect({
  data,
  value,
  onChange,
  label,
  className,
  testId,
}: {
  data: MoneyDto;
  value: string;
  onChange: (id: string) => void;
  label: string;
  className?: string;
  testId: string;
}) {
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className ?? field}
      aria-label={label}
      data-testid={testId}
    >
      {data.accounts
        .filter((a) => !a.archived || a.id === value)
        .map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
    </Select>
  );
}

export function CategorySelect({
  data,
  value,
  onChange,
  className,
  kind,
  testId,
}: {
  data: MoneyDto;
  value: string | null;
  onChange: (id: string | null) => void;
  className?: string;
  kind?: 'expense' | 'income';
  testId: string;
}) {
  const t = useTranslations('money');
  return (
    <Select
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      className={className ?? field}
      aria-label={t('category')}
      data-testid={testId}
    >
      <option value="">{t('noCategory')}</option>
      {data.categories
        .filter((c) => !kind || c.kind === kind || c.id === value)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.icon?.type === 'emoji' ? `${c.icon.value} ${c.name}` : c.name}
          </option>
        ))}
    </Select>
  );
}

/** Gemerktes Konto für neue Buchungen, nur in diesem Browser */
export function defaultAccount(data: MoneyDto): string {
  const open = data.accounts.filter((a) => !a.archived);
  let last: string | null = null;
  try {
    last = window.localStorage.getItem('jotion:money-account');
  } catch {
    /* ohne Speicher das erste Konto */
  }
  return (open.find((a) => a.id === last) ?? open[0] ?? data.accounts[0])?.id ?? '';
}
export function rememberAccount(id: string): void {
  try {
    window.localStorage.setItem('jotion:money-account', id);
  } catch {
    /* dann eben nicht */
  }
}
