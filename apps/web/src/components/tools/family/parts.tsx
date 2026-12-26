'use client';

import type { ContactColor, FamilyEventDto, FamilyPersonDto, PageIcon } from '@jotion/shared';
import { CONTACT_COLORS } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Car, Check, MapPin, Repeat2, SmilePlus, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { IconPicker } from '../../page/icon-picker';
import { colorVars } from '../../school/use-school';
import { ContactAvatar } from '../contacts/contact-avatar';
import { field as inputField } from '../money/parts';
import { useDayFormat } from './use-family';

export {
  caption,
  field,
  primary as primaryButton,
  quiet as quietButton,
  secondary as secondaryButton,
} from '../money/parts';

/** Bild oder Anfangsbuchstabe; mehrere Personen überlappen sich */
export function Faces({
  people,
  size = 20,
  max = 4,
}: {
  people: FamilyPersonDto[];
  size?: number;
  max?: number;
}) {
  return (
    <span className="flex shrink-0" title={people.map((p) => p.name).join(', ')}>
      {people.slice(0, max).map((p, i) => (
        <ContactAvatar
          key={p.id}
          contact={p}
          size={size}
          className={cn(i > 0 && '-ml-1.5 shadow-[0_0_0_2px_var(--bg)]')}
        />
      ))}
      {people.length > max && (
        <span className="ml-1 self-center text-[11px] text-fg-muted">+{people.length - max}</span>
      )}
    </span>
  );
}

/** Personen an- und abwählen; `everyone` steht vorn und heißt "keine bestimmte" */
export function PeoplePicker({
  people,
  value,
  onChange,
  everyone,
  single,
  label,
  testId,
}: {
  people: FamilyPersonDto[];
  value: string[];
  onChange: (ids: string[]) => void;
  everyone: string;
  single?: boolean;
  label: string;
  testId: string;
}) {
  const chip =
    'flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[13px] transition-colors touch:h-10 touch:px-3';
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label} data-testid={testId}>
      <button
        type="button"
        aria-pressed={!value.length}
        onClick={() => onChange([])}
        className={cn(
          chip,
          value.length
            ? 'border-border text-fg-muted hover:bg-hover'
            : 'border-accent bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] font-medium',
        )}
      >
        {!single && <Users className="size-4" aria-hidden />}
        {everyone}
      </button>
      {people.map((p) => {
        const on = value.includes(p.id);
        const tint = colorVars(p.color);
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            onClick={() =>
              // In der Reihenfolge der Auswahl: So wechseln sich Aufgaben auch ab
              onChange(on ? value.filter((id) => id !== p.id) : single ? [p.id] : [...value, p.id])
            }
            className={cn(chip, 'pl-1.5', on ? 'font-medium' : 'border-border hover:bg-hover')}
            style={on ? { background: tint.bg, borderColor: tint.fg } : undefined}
            data-name={p.name}
          >
            <ContactAvatar contact={p} size={20} />
            {p.name}
          </button>
        );
      })}
    </div>
  );
}

/** Wochentage zum Antippen, 1 = Montag */
export function WeekdayPicker({
  value,
  onChange,
  label,
}: {
  value: number[];
  onChange: (days: number[]) => void;
  label: string;
}) {
  const fmt = useDayFormat();
  return (
    <div className="flex gap-1" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5, 6, 7].map((d) => {
        const on = value.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            aria-label={fmt.weekday(d, 'long')}
            onClick={() =>
              onChange(on ? value.filter((x) => x !== d) : [...value, d].sort((a, b) => a - b))
            }
            className={cn(
              'h-8 min-w-0 flex-1 rounded-lg text-[13px] touch:h-11',
              on ? 'bg-accent font-medium text-white' : 'bg-hover text-fg-muted hover:text-fg',
            )}
            data-testid={`family-weekday-${d}`}
          >
            {fmt.weekday(d, 'short')}
          </button>
        );
      })}
    </div>
  );
}

export function ColorPicker({
  value,
  onChange,
}: {
  value: ContactColor;
  onChange: (c: ContactColor) => void;
}) {
  const t = useTranslations('contacts');
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('color')}>
      {CONTACT_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={t(`colors.${c}`)}
          onClick={() => onChange(c)}
          className={cn(
            'size-5 rounded-full transition-transform hover:scale-110 touch:size-7',
            value === c && 'shadow-[0_0_0_2px_var(--bg-elevated),0_0_0_4px_var(--fg-subtle)]',
          )}
          style={{ background: `var(--c-${c})` }}
        />
      ))}
    </div>
  );
}

/** Kleine ganze Zahl; während des Tippens darf das Feld leer sein */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  label,
  testId,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  label: string;
  testId: string;
}) {
  const [text, setText] = useState(String(value));
  const set = (raw: string) => {
    setText(raw);
    const n = Number(raw);
    if (raw && Number.isInteger(n) && n >= min && n <= max) onChange(n);
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={text}
      aria-label={label}
      onChange={(e) => set(e.target.value)}
      onBlur={() => setText(String(value))}
      className={`${inputField} w-24`}
      data-testid={testId}
    />
  );
}

/** Symbol einer Aufgabe oder Belohnung wählen */
export function IconButtonPicker({
  ws,
  icon,
  onChange,
  children,
}: {
  ws: string;
  icon: PageIcon | null;
  onChange: (icon: PageIcon | null) => void;
  children?: ReactNode;
}) {
  const t = useTranslations('family');
  return (
    <IconPicker workspaceId={ws} hasIcon={!!icon} onSelect={onChange}>
      <button
        type="button"
        aria-label={t('picture')}
        title={t('picture')}
        className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-hover text-[26px] hover:bg-active"
        data-testid="family-icon"
      >
        {children ?? <SmilePlus className="size-5 text-fg-muted" />}
      </button>
    </IconPicker>
  );
}

/** Löschen mit einem zweiten Tipp zur Sicherheit */
export function RemoveButton({
  label,
  confirm,
  onRemove,
  testId,
}: {
  label: string;
  confirm: string;
  onRemove: () => void;
  testId: string;
}) {
  const [asked, setAsked] = useState(false);
  return (
    <button
      type="button"
      onClick={() => (asked ? onRemove() : setAsked(true))}
      onBlur={() => setAsked(false)}
      className={cn(
        'mr-auto h-9 rounded-lg px-3 text-[14px] touch:h-11',
        asked
          ? 'bg-[var(--cb-red)] font-medium text-[var(--c-red)]'
          : 'text-fg-muted hover:bg-hover hover:text-[var(--c-red)]',
      )}
      data-testid={testId}
    >
      {asked ? confirm : label}
    </button>
  );
}

export const dialogFooter =
  'sticky -bottom-5 -mx-5 -mb-5 flex items-center justify-end gap-2 border-t border-border bg-bg-elevated px-5 py-3';
export const dialogClass = 'top-[6vh] max-h-[88dvh] max-w-[520px] overflow-y-auto';

export const timeText = (e: Pick<FamilyEventDto, 'startTime' | 'endTime'>) =>
  e.startTime ? `${e.startTime}${e.endTime ? `–${e.endTime}` : ''}` : null;

/** Termin als Karte in der Farbe der Person; gehört er mehreren, zeigt er ihre Gesichter */
export function EventCard({
  event: e,
  people,
  tint,
  faces,
  helperFor,
  day,
  onOpen,
  large,
}: {
  event: FamilyEventDto;
  people: FamilyPersonDto[];
  tint?: string;
  faces?: boolean;
  /** Steht hier nur, weil diese Person begleitet */
  helperFor?: boolean;
  day: string;
  onOpen?: (e: FamilyEventDto, day: string) => void;
  large?: boolean;
}) {
  const t = useTranslations('family');
  const color = colorVars(tint);
  const time = timeText(e);
  const persons = people.filter((p) => e.personIds.includes(p.id));
  const helper = people.find((p) => p.id === e.helperId);
  return (
    <button
      type="button"
      onClick={() => onOpen?.(e, day)}
      className={cn(
        'flex w-full min-w-0 items-start gap-2 rounded-lg border-l-[3px] px-2 py-1.5 text-left transition-[filter] hover:brightness-[0.97] dark:hover:brightness-110 touch:py-2.5',
        large ? 'text-[1.05em]' : 'text-[13px]',
        helperFor && 'rounded-l-none border-dashed',
      )}
      style={{
        borderColor: tint ? color.fg : 'var(--fg-subtle)',
        background: helperFor
          ? 'transparent'
          : tint
            ? `color-mix(in srgb, ${color.fg} 13%, var(--bg-elevated))`
            : 'var(--hover)',
      }}
      data-testid="family-event"
      data-title={e.title}
      data-day={day}
    >
      <span className="min-w-0 flex-1">
        {time && (
          <span className="block text-[0.88em] tabular-nums text-fg-muted" data-testid="time">
            {time}
          </span>
        )}
        <span className={cn('block break-words leading-snug', !helperFor && 'font-medium')}>
          {helperFor
            ? t('helps', { title: e.title, names: persons.map((p) => p.name).join(', ') })
            : e.title}
        </span>
        {!helperFor && (e.place || helper) && (
          <span className="mt-0.5 flex flex-wrap gap-x-2 text-[0.88em] text-fg-muted">
            {e.place && (
              <span className="flex min-w-0 items-center gap-1">
                <MapPin className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{e.place}</span>
              </span>
            )}
            {helper && (
              <span className="flex items-center gap-1">
                <Car className="size-3 shrink-0" aria-label={t('helper')} />
                {helper.name}
              </span>
            )}
          </span>
        )}
      </span>
      {faces && persons.length > 0 && <Faces people={persons} size={large ? 26 : 20} />}
      {e.repeat !== 'none' && !large && (
        <Repeat2 className="mt-0.5 size-3 shrink-0 text-fg-subtle" aria-label={t('repeats')} />
      )}
    </button>
  );
}

/** Runder Haken, groß genug für Kinderfinger */
export function BigCheck({
  done,
  color,
  size = 28,
}: {
  done: boolean;
  color: string;
  size?: number;
}) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border-2 text-white transition-transform motion-reduce:transition-none',
        done && 'scale-105',
      )}
      style={{
        width: size,
        height: size,
        borderColor: color,
        background: done ? color : 'transparent',
      }}
      aria-hidden
    >
      {done && <Check style={{ width: size * 0.6, height: size * 0.6 }} strokeWidth={3.5} />}
    </span>
  );
}
