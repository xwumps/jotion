'use client';

import type { CalendarSourceDto, DateValue } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ArrowUpRight, Check, PanelRight, Trash2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { fromFields, shiftStart, toFields, type DateFields } from '@/lib/calendar';
import { pageHref } from '@/lib/format';
import { minuteFromClock } from '@/lib/planner';
import { isTouchDevice, useIsNarrow } from '@/lib/touch';
import { clock, colorVars, useSchoolFormat } from '../../school/use-school';
import { DateField } from '../../ui/date-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { IconButton } from '../../ui/icon-button';
import { Popover, PopoverAnchor, PopoverContent } from '../../ui/popover';
import { Select } from '../../ui/select';
import { Switch } from '../../ui/switch';
import { Tooltip } from '../../ui/tooltip';
import type { Entry } from './entries';

const TIME =
  'h-8 w-[88px] rounded-lg border border-border bg-bg px-2 text-[14px] tabular-nums outline-none focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_18%,transparent)] touch:h-9 touch:text-[16px] touch:w-[104px] [&::-webkit-calendar-picker-indicator]:hidden';

/** Fenster neben dem Eintrag, auf dem Handy in der Mitte */
function Frame({
  rect,
  label,
  onClose,
  children,
}: {
  rect: DOMRect;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const narrow = useIsNarrow();
  const anchor = useRef({ getBoundingClientRect: () => rect });
  anchor.current.getBoundingClientRect = () => rect;
  if (narrow)
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent title={label} data-testid="cal-popup">
          {children}
        </DialogContent>
      </Dialog>
    );
  return (
    <Popover open onOpenChange={(o) => !o && onClose()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        side="right"
        align="start"
        sideOffset={10}
        aria-label={label}
        className="w-[340px] p-4"
        // Mit markiertem Titelfeld (Anlegen) dorthin, sonst auf das Fenster: der erste Knopf löscht
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          const el = e.currentTarget as HTMLElement;
          (el.querySelector<HTMLElement>('[data-autofocus]') ?? el).focus({ preventScroll: true });
        }}
        data-testid="cal-popup"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** Beginn und Ende; das Ende wandert mit, wenn sich der Beginn ändert */
function DateFieldsEditor({
  fields: f,
  onChange,
  dayOnly,
}: {
  fields: DateFields;
  onChange: (f: DateFields) => void;
  /** To-dos in Seiten haben nur einen Tag */
  dayOnly?: boolean;
}) {
  const t = useTranslations('calendarTool');
  const time = (key: 'from' | 'to') => (
    <input
      type="time"
      value={clock(f[key])}
      onChange={(e) => {
        const m = minuteFromClock(e.target.value);
        if (m === null) return;
        onChange(key === 'from' ? shiftStart(f, f.startDay, m) : { ...f, to: m });
      }}
      aria-label={t(key === 'from' ? 'startTime' : 'endTime')}
      className={TIME}
      data-testid={`cal-${key}`}
    />
  );
  const row = 'grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-2';
  return (
    <div className="flex flex-col gap-2 text-[13px]">
      <div className={row}>
        <span className="text-fg-muted">{t(dayOnly ? 'on' : 'from')}</span>
        <DateField
          value={f.startDay}
          onChange={(d) => onChange(shiftStart(f, d, f.from))}
          aria-label={t('startDay')}
          className="min-w-0 touch:h-9"
          data-testid="cal-start-day"
        />
        {!f.allDay && time('from')}
      </div>
      {!dayOnly && (
        <>
          <div className={row}>
            <span className="text-fg-muted">{t('to')}</span>
            <DateField
              value={f.endDay}
              onChange={(d) => onChange({ ...f, endDay: d })}
              aria-label={t('endDay')}
              className="min-w-0 touch:h-9"
              data-testid="cal-end-day"
            />
            {!f.allDay && time('to')}
          </div>
          <label className="flex min-h-8 cursor-pointer items-center justify-between">
            {t('allDay')}
            <Switch
              checked={f.allDay}
              onCheckedChange={(allDay) =>
                onChange({
                  ...f,
                  allDay,
                  // Ein Ende um Mitternacht soll keinen zweiten Tag ergeben
                  ...(allDay && f.to === 0 && f.endDay > f.startDay ? { endDay: f.startDay } : {}),
                })
              }
              data-testid="cal-all-day-switch"
            />
          </label>
        </>
      )}
    </div>
  );
}

const TITLE =
  'w-full border-b border-border bg-transparent pb-2 text-[17px] font-semibold outline-none transition-colors placeholder:font-normal placeholder:text-fg-subtle focus:border-accent disabled:text-fg';

/** Neuen Eintrag anlegen: Titel, Zeit und Kalender */
export function CreatePopup({
  rect,
  date,
  calendars,
  calendar,
  color,
  pending,
  onChange,
  onCalendar,
  onSave,
  onClose,
}: {
  rect: DOMRect;
  date: DateValue;
  /** Kalender, in die geschrieben werden darf */
  calendars: CalendarSourceDto[];
  /** Gewählter Kalender; null: wird angelegt */
  calendar: string | null;
  color: string;
  pending: boolean;
  onChange: (v: { title: string; date: DateValue }) => void;
  onCalendar: (id: string) => void;
  onSave: (v: { title: string; date: DateValue }) => void;
  onClose: () => void;
}) {
  const t = useTranslations('calendarTool');
  const [title, setTitle] = useState('');
  const [fields, setFields] = useState(() => toFields(date));
  const value = fromFields(fields);
  const change = (next: { title?: string; fields?: DateFields }) => {
    if (next.title !== undefined) setTitle(next.title);
    if (next.fields) setFields(next.fields);
    const d = fromFields(next.fields ?? fields);
    if (d) onChange({ title: next.title ?? title, date: d });
  };
  return (
    <Frame rect={rect} label={t('newEntry')} onClose={onClose}>
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          if (value && !pending) onSave({ title: title.trim(), date: value });
        }}
        className="flex flex-col gap-4"
        data-testid="cal-create"
      >
        <input
          data-autofocus={!isTouchDevice() || undefined}
          value={title}
          onChange={(e) => change({ title: e.target.value })}
          placeholder={t('titlePlaceholder')}
          aria-label={t('title')}
          maxLength={2000}
          className={TITLE}
          data-testid="cal-title"
        />
        <DateFieldsEditor fields={fields} onChange={(f) => change({ fields: f })} />
        {!value && <p className="text-[12px] text-[var(--c-red)]">{t('endBeforeStart')}</p>}
        <div className="flex items-center gap-2">
          <span
            className="size-3 shrink-0 rounded-[4px]"
            style={{ background: colorVars(color).fg }}
          />
          <Select
            value={calendar ?? ''}
            onChange={(e) => onCalendar(e.target.value)}
            aria-label={t('calendar')}
            className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-[13px] hover:bg-hover"
            data-testid="cal-target"
          >
            {!calendars.length && <option value="">{t('ownCalendar')}</option>}
            {calendars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title || t('untitled')}
              </option>
            ))}
          </Select>
          <button
            type="submit"
            disabled={!value || pending}
            aria-busy={pending}
            className="h-8 shrink-0 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-10"
            data-testid="cal-save"
          >
            {t('save')}
          </button>
        </div>
      </form>
    </Frame>
  );
}

/** Einzelheiten eines Eintrags: ändern, abhaken, löschen, öffnen */
export function EntryPopup({
  ws,
  rect,
  entry: e,
  pending,
  onSave,
  onToggle,
  onTrash,
  onPeek,
  onClose,
}: {
  ws: string;
  rect: DOMRect;
  entry: Entry;
  pending: boolean;
  onSave: (v: { title: string; date: DateValue }) => void;
  onToggle: () => void;
  onTrash: () => void;
  onPeek: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('calendarTool');
  const fmt = useSchoolFormat();
  const [title, setTitle] = useState(e.title);
  const [initial] = useState(() => toFields(e.date));
  const [fields, setFields] = useState(initial);
  const todo = e.kind === 'todo';
  const value = fromFields(fields);
  const moved = fields !== initial;
  const dirty = moved || title.trim() !== e.title;
  const { fg } = colorVars(e.color);
  const f = fields;
  const when = [
    fmt.day(f.startDay, { weekday: 'long', day: 'numeric', month: 'long' }),
    f.endDay > f.startDay && !(f.endDay === f.startDay)
      ? `– ${fmt.day(f.endDay, { weekday: 'short', day: 'numeric', month: 'long' })}`
      : '',
    !f.allDay && `${clock(f.from)}${e.date.end ? ` – ${clock(f.to)}` : ''}`,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Frame rect={rect} label={t('entry')} onClose={onClose}>
      <form
        method="post"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!dirty) return onClose();
          // Unveränderte Zeit nicht neu schreiben: sonst bekäme ein Eintrag ohne Ende eines
          if (value && !pending) onSave({ title: title.trim(), date: moved ? value : e.date });
        }}
        className="flex flex-col gap-3.5"
      >
        <div className="flex items-center gap-1 text-[12px] text-fg-muted">
          <span className="mr-1 size-3 shrink-0 rounded-[4px]" style={{ background: fg }} />
          <span className="min-w-0 flex-1 truncate" data-testid="cal-source">
            {e.source || t(e.calendar === 'shared' ? 'shared' : 'untitled')}
          </span>
          {e.canEdit && !todo && (
            <Tooltip label={t('delete')}>
              <IconButton aria-label={t('delete')} onClick={onTrash} data-testid="cal-delete">
                <Trash2 />
              </IconButton>
            </Tooltip>
          )}
          {!todo && e.source && (
            <Tooltip label={t('peek')}>
              <IconButton aria-label={t('peek')} onClick={onPeek} data-testid="cal-peek">
                <PanelRight />
              </IconButton>
            </Tooltip>
          )}
          <IconButton aria-label={t('close')} onClick={onClose} className="max-sm:hidden">
            <X />
          </IconButton>
        </div>
        <div className="flex items-start gap-2.5">
          {e.canCheck && (
            <button
              type="button"
              role="checkbox"
              aria-checked={e.done}
              aria-label={t('done', { title: e.title || t('untitled') })}
              onClick={onToggle}
              className="jt-hit mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 transition-all active:scale-90"
              style={{ borderColor: fg, background: e.done ? fg : 'transparent' }}
              data-testid="cal-check"
            >
              <Check
                className={cn('size-3 text-white transition-transform', !e.done && 'scale-0')}
                strokeWidth={3.5}
              />
            </button>
          )}
          <input
            value={title}
            disabled={!e.canEdit || todo}
            onChange={(ev) => setTitle(ev.target.value)}
            placeholder={t('untitled')}
            aria-label={t('title')}
            maxLength={2000}
            className={cn(
              TITLE,
              (!e.canEdit || todo) && 'border-transparent',
              e.done && 'line-through',
            )}
            data-testid="cal-title"
          />
        </div>
        {e.canEdit ? (
          <DateFieldsEditor fields={fields} onChange={setFields} dayOnly={todo} />
        ) : (
          <p className="text-[13px] text-fg-muted">{when}</p>
        )}
        {!value && <p className="text-[12px] text-[var(--c-red)]">{t('endBeforeStart')}</p>}
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <Link
            href={`${pageHref(ws, e.pageId)}${todo ? `#${encodeURIComponent(e.blockId!)}` : ''}`}
            className="-ml-1.5 flex h-8 items-center gap-1 rounded-md px-1.5 text-[13px] text-fg-muted hover:bg-hover hover:text-fg touch:h-10"
            data-testid="cal-open-page"
          >
            <ArrowUpRight className="size-4" />
            {t('openPage')}
          </Link>
          {e.canEdit && (
            <button
              type="submit"
              disabled={!dirty || !value || pending}
              aria-busy={pending}
              className="h-8 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-white transition-opacity hover:bg-accent-hover disabled:opacity-40 touch:h-10"
              data-testid="cal-save"
            >
              {t('save')}
            </button>
          )}
        </div>
      </form>
    </Frame>
  );
}
