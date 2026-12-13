import { optionSoft } from '../../lib/option-colors';
import type {
  DateValue,
  NumberConfig,
  OptionColorValue,
  PropertyDto,
  PropertyType,
  RowDto,
} from '@jotion/shared';
import {
  AtSign,
  Calendar,
  CheckSquare,
  CircleDot,
  Clock,
  FileText,
  Fingerprint,
  Hash,
  Link,
  List,
  MousePointerClick,
  Paperclip,
  Phone,
  Sigma,
  Tags,
  Text,
  Type,
  User,
  UserPen,
  type LucideIcon,
} from 'lucide-react';

export const PROPERTY_ICONS: Record<PropertyType, LucideIcon> = {
  title: Type,
  text: Text,
  number: Hash,
  select: CircleDot,
  multi_select: Tags,
  status: List,
  date: Calendar,
  person: User,
  checkbox: CheckSquare,
  url: Link,
  email: AtSign,
  phone: Phone,
  files: Paperclip,
  created_time: Clock,
  created_by: User,
  last_edited_time: Clock,
  last_edited_by: UserPen,
  unique_id: Fingerprint,
  relation: FileText,
  rollup: Sigma,
  formula: Sigma,
  button: MousePointerClick,
};

/** Hintergrund einer Option (Notion-Farben aus den Design-Tokens). */
export function optionStyle(color: string | undefined): React.CSSProperties {
  if (!color || color === 'default') return { background: optionSoft(color) };
  return { background: optionSoft(color), color: 'var(--fg)' };
}

const CURRENCIES: Partial<Record<NumberConfig['format'], string>> = {
  euro: 'EUR',
  dollar: 'USD',
  pound: 'GBP',
  yen: 'JPY',
  franc: 'CHF',
};

export function formatNumber(n: number, config: NumberConfig | undefined, locale: string): string {
  const fmt = config?.format ?? 'number';
  const precision = config?.precision ?? undefined;
  const digits =
    precision === undefined || precision === null
      ? {}
      : { minimumFractionDigits: precision, maximumFractionDigits: precision };
  const currency = CURRENCIES[fmt];
  if (currency)
    return new Intl.NumberFormat(locale, { style: 'currency', currency, ...digits }).format(n);
  if (fmt === 'percent')
    return new Intl.NumberFormat(locale, { style: 'percent', ...digits }).format(n / 100);
  if (fmt === 'number_with_commas')
    return new Intl.NumberFormat(locale, { useGrouping: true, ...digits }).format(n);
  return new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: 10,
    ...digits,
  }).format(n);
}

/** Heute als YYYY-MM-DD in der Zeitzone des Browsers */
function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** „Heute“, „morgen“, „in 3 Tagen“, „vor 2 Tagen“; null, wenn weiter als eine Woche entfernt */
export function relativeDay(day: string, locale: string, now = new Date()): string | null {
  const diff = Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${localDayKey(now)}T00:00:00Z`)) / 86_400_000,
  );
  if (Math.abs(diff) > 6) return null;
  const text = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(diff, 'day');
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

export function formatDay(day: string, locale: string, format = 'full'): string {
  const d = new Date(`${day}T00:00:00Z`);
  const [y, m, dd] = day.split('-');
  switch (format) {
    case 'iso':
      return day;
    case 'year_month_day':
      return `${y}/${m}/${dd}`;
    case 'month_day_year':
      return `${m}/${dd}/${y}`;
    case 'day_month_year':
      return `${dd}/${m}/${y}`;
    case 'relative':
      return relativeDay(day, locale) ?? formatDay(day, locale, 'full');
  }
  const opts: Intl.DateTimeFormatOptions =
    format === 'short'
      ? { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }
      : { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };
  return new Intl.DateTimeFormat(locale, opts).format(d);
}

export function formatInstant(iso: string, locale: string, format = 'full', h12 = false): string {
  const d = new Date(iso);
  if (format !== 'full' && format !== 'short') {
    const time = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: h12,
    }).format(d);
    return `${formatDay(localDayKey(d), locale, format)} ${time}`;
  }
  const opts: Intl.DateTimeFormatOptions =
    format === 'short'
      ? { day: '2-digit', month: '2-digit', year: 'numeric' }
      : { day: 'numeric', month: 'long', year: 'numeric' };
  return new Intl.DateTimeFormat(locale, {
    ...opts,
    hour: '2-digit',
    minute: '2-digit',
    hour12: h12,
  }).format(d);
}

export function formatDate(
  v: DateValue,
  locale: string,
  config?: { dateFormat?: string; timeFormat?: string },
): string {
  const one = (s: string) =>
    v.hasTime
      ? formatInstant(s, locale, config?.dateFormat, config?.timeFormat === '12h')
      : formatDay(s, locale, config?.dateFormat);
  return v.end ? `${one(v.start)} → ${one(v.end)}` : one(v.start);
}

/** Wert eines Properties für eine Zeile (abgeleitete Typen aus den Seitenfeldern). */
export function cellValue(row: RowDto, prop: PropertyDto): unknown {
  switch (prop.type) {
    case 'title':
      return row.title;
    case 'created_time':
      return row.createdAt;
    case 'last_edited_time':
      return row.lastEditedAt;
    case 'created_by':
      return row.createdById;
    case 'last_edited_by':
      return row.lastEditedById;
    default:
      return row.values[prop.id] ?? null;
  }
}

export function optionsOf(
  prop: PropertyDto,
): { id: string; name: string; color: OptionColorValue; group?: string }[] {
  return (
    (
      prop.config as {
        options?: { id: string; name: string; color: OptionColorValue; group?: string }[];
      }
    ).options ?? []
  );
}

/** Text einer Zelle für Suche/Kopieren. */
export function uniqueIdLabel(prop: PropertyDto, n: number): string {
  const prefix = (prop.config as { prefix?: string | null }).prefix;
  return prefix ? `${prefix}-${n}` : String(n);
}
