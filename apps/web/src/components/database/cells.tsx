'use client';

import { optionStrong } from '@/lib/option-colors';
import {
  DATE_FORMAT_MENU,
  DAY_REMINDERS,
  canInteractWith,
  isReadonlyType,
  TIME_REMINDERS,
  type DateFormat,
  type DateValue,
  type ReminderDto,
  type ReminderOffset,
  type FileValue,
  type MemberDto,
  type NumberConfig,
  type PropertyDto,
  type RowDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  BellRing,
  Check,
  ChevronRight,
  ExternalLink,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api, apiGet, apiPut, errorMessage } from '@/lib/api-client';
import { Calendar, dayKey, formatDayInput, parseDayInput } from '../ui/date-picker';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Switch } from '../ui/switch';
import {
  cellValue,
  formatDate,
  formatInstant,
  formatNumber,
  optionsOf,
  optionStyle,
  uniqueIdLabel,
} from './property-meta';
import { cellToText, textToValue } from './cell-clipboard';
import { ComputedDisplay, RelationDisplay, RelationEditor } from './computed-cells';
import { OptionMenu, type OptionLike } from './option-menu';
import type { DatabaseActions } from './use-database';
import { enablePush, pushSupported } from '../../lib/push';
import { autoFocusSearch } from '@/lib/touch';

export interface CellContext {
  workspaceId: string;
  members: MemberDto[];
  actions: DatabaseActions;
  editable: boolean;
  /**
   * 1.3.9: Stufe "interagieren" ohne Bearbeiten: Häkchen, Status und Auswahl (nur vorhandene
   * Optionen) setzen und Knöpfe drücken.
   */
  interactive?: boolean;
}

/** Darf der Wert dieses Property geändert werden (bearbeiten oder interagieren)? */
export const canChangeValue = (ctx: CellContext, type: string) =>
  ctx.editable || (Boolean(ctx.interactive) && canInteractWith(type));

const memberName = (members: MemberDto[], id: string) =>
  members.find((m) => m.userId === id)?.name ?? '?';
const isGuest = (members: MemberDto[], id: string) =>
  Boolean(members.find((m) => m.userId === id)?.guest);

/** Zahl wie in Notion als Zahl, Balken oder Ring (Anteil = Wert / "Teilen durch"). */
export function NumberValue({ value, config }: { value: number; config?: NumberConfig }) {
  const locale = useLocale();
  const text = formatNumber(value, config, locale);
  const display = config?.display ?? 'number';
  if (display === 'number')
    return <span className="jt-num ml-auto truncate tabular-nums">{text}</span>;
  const ratio = Math.min(Math.max(value / (config?.divideBy || 100), 0), 1);
  const color = `var(--c-${config?.displayColor ?? 'green'})`;
  const label = config?.showNumber !== false && (
    <span className="shrink-0 truncate tabular-nums">{text}</span>
  );
  if (display === 'ring') {
    const r = 7;
    const c = 2 * Math.PI * r;
    return (
      <span
        className="flex min-w-0 items-center gap-1.5"
        data-testid="number-ring"
        data-ratio={ratio}
      >
        <svg viewBox="0 0 18 18" className="size-[18px] shrink-0 -rotate-90" aria-hidden>
          <circle cx="9" cy="9" r={r} fill="none" stroke="var(--border)" strokeWidth="2.5" />
          <circle
            cx="9"
            cy="9"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={`${ratio * c} ${c}`}
          />
        </svg>
        {label}
      </span>
    );
  }
  return (
    <span
      className="flex w-full min-w-0 items-center gap-2"
      data-testid="number-bar"
      data-ratio={ratio}
    >
      {label}
      <span className="h-1 min-w-[24px] flex-1 overflow-hidden rounded-full bg-[var(--border)]">
        <span
          className="block h-full rounded-full"
          style={{ width: `${ratio * 100}%`, background: color }}
        />
      </span>
    </span>
  );
}

export function OptionChip({
  name,
  color,
  onRemove,
  dot,
}: {
  name: string;
  color?: Parameters<typeof optionStyle>[0];
  onRemove?: () => void;
  /** Status: runde Pille mit farbigem Punkt wie in Notion */
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 max-w-full shrink-0 items-center gap-1 truncate px-1.5 text-[13px] leading-5',
        dot ? 'rounded-full pl-2 pr-2' : 'rounded-[5px]',
      )}
      style={optionStyle(color)}
    >
      {dot && (
        <span
          className="size-1.5 shrink-0 rounded-full"
          style={{
            background: optionStrong(color),
          }}
          aria-hidden
        />
      )}
      <span className="truncate">{name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="x"
          className="opacity-60 hover:opacity-100"
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}

function PersonChip({ name, guest }: { name: string; guest?: boolean }) {
  const t = useTranslations('database');
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px]">
      <span className="flex size-5 items-center justify-center rounded-full bg-active text-[11px] font-medium uppercase">
        {name.slice(0, 1)}
      </span>
      <span className="truncate">{name}</span>
      {/* 1.3.9: Gäste über Freigabelinks mit kleinem grauen G */}
      {guest && (
        <span
          className="flex h-4 shrink-0 items-center rounded-sm bg-active px-1 text-[10px] font-semibold leading-none text-fg-subtle"
          title={t('guestHint')}
          aria-label={t('guestHint')}
          data-testid="guest-badge"
        >
          G
        </span>
      )}
    </span>
  );
}

/** Anzeige eines Werts (ohne Bearbeitung). */
export function ValueDisplay({
  prop,
  row,
  members,
  wrap,
}: {
  prop: PropertyDto;
  row: RowDto;
  members: MemberDto[];
  wrap?: boolean;
}) {
  const locale = useLocale();
  if (prop.type === 'button') return <ButtonCell prop={prop} row={row} />;
  if (prop.type === 'relation') return <RelationDisplay prop={prop} row={row} wrap={wrap} />;
  if (prop.type === 'formula' || prop.type === 'rollup')
    return <ComputedDisplay prop={prop} value={row.values[prop.id] as never} wrap={wrap} />;
  const v = cellValue(row, prop);
  const cfg = prop.config as Record<string, unknown>;
  const textCls = cn('min-w-0', wrap ? 'whitespace-pre-wrap break-words' : 'truncate');
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0))
    return prop.type === 'checkbox' ? <CheckboxBox checked={false} /> : null;
  switch (prop.type) {
    case 'title':
    case 'text':
    case 'phone':
      return <span className={textCls}>{String(v)}</span>;
    case 'url':
      return (
        <a
          href={/^https?:\/\//i.test(String(v)) ? String(v) : `https://${String(v)}`}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={cn(textCls, 'underline decoration-border underline-offset-2')}
          onClick={(e) => e.stopPropagation()}
        >
          {String(v)}
        </a>
      );
    case 'email':
      return (
        <a
          href={`mailto:${String(v)}`}
          className={cn(textCls, 'underline decoration-border underline-offset-2')}
          onClick={(e) => e.stopPropagation()}
        >
          {String(v)}
        </a>
      );
    case 'number':
      return <NumberValue value={v as number} config={prop.config as NumberConfig} />;
    case 'unique_id':
      return <span className="truncate tabular-nums">{uniqueIdLabel(prop, v as number)}</span>;
    case 'select':
    case 'status': {
      const o = optionsOf(prop).find((x) => x.id === v);
      return o ? <OptionChip name={o.name} color={o.color} dot={prop.type === 'status'} /> : null;
    }
    case 'multi_select': {
      const opts = optionsOf(prop);
      return (
        <span className={cn('flex min-w-0 gap-1', wrap ? 'flex-wrap' : 'overflow-hidden')}>
          {(v as string[]).map((id) => {
            const o = opts.find((x) => x.id === id);
            return o ? <OptionChip key={id} name={o.name} color={o.color} /> : null;
          })}
        </span>
      );
    }
    case 'person':
      return (
        <span className={cn('flex min-w-0 gap-2', wrap ? 'flex-wrap' : 'overflow-hidden')}>
          {(v as string[]).map((id) => (
            <PersonChip key={id} name={memberName(members, id)} guest={isGuest(members, id)} />
          ))}
        </span>
      );
    case 'created_by':
    case 'last_edited_by':
      return (
        <PersonChip name={memberName(members, String(v))} guest={isGuest(members, String(v))} />
      );
    case 'checkbox':
      return <CheckboxBox checked={v === true} />;
    case 'date':
      return (
        <span className={textCls}>
          {formatDate(v as DateValue, locale, cfg as { dateFormat?: string; timeFormat?: string })}
        </span>
      );
    case 'created_time':
    case 'last_edited_time':
      return (
        <span className={textCls}>
          {formatInstant(String(v), locale, cfg.dateFormat as string | undefined)}
        </span>
      );
    case 'files':
      return (
        <span className={cn('flex min-w-0 gap-1', wrap ? 'flex-wrap' : 'overflow-hidden')}>
          {(v as FileValue[]).map((f, i) => (
            <span
              key={i}
              className="inline-flex shrink-0 items-center gap-1 rounded-[3px] bg-active px-1.5 text-[13px]"
            >
              <Paperclip className="size-3" />
              {f.name}
            </span>
          ))}
        </span>
      );
    default:
      return null;
  }
}

function CheckboxBox({ checked }: { checked: boolean }) {
  return (
    <span
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded-[3px] border',
        checked ? 'border-accent bg-accent text-white' : 'border-fg-subtle',
      )}
    >
      {checked && <Check className="size-3" strokeWidth={3} />}
    </span>
  );
}

const INLINE_TYPES = ['title', 'text', 'number', 'url', 'email', 'phone'];

/**
 * Wert mit Bearbeitung: Klick öffnet je nach Typ ein Eingabefeld oder ein Auswahlfenster.
 * variant "cell" für Tabellenzellen, "panel" für den Properties-Bereich einer Zeile.
 */
export function ValueEditor({
  prop,
  row,
  ctx,
  variant,
  wrap,
  children,
}: {
  prop: PropertyDto;
  row: RowDto;
  ctx: CellContext;
  variant: 'cell' | 'panel';
  wrap?: boolean;
  /** Zusätzliche Elemente in der Anzeige (z. B. "Öffnen" beim Titel) */
  children?: ReactNode;
}) {
  const t = useTranslations('database');
  const [editing, setEditing] = useState(false);
  const [seed, setSeed] = useState<string | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  /** Nach Enter/Escape im Eingabefeld die Zelle wieder fokussieren (Pfeiltasten gehen weiter) */
  const refocus = useRef(false);
  useEffect(() => {
    if (!editing && refocus.current) {
      refocus.current = false;
      triggerRef.current?.focus();
    }
  }, [editing]);
  const readonly = !canChangeValue(ctx, prop.type) || isReadonlyType(prop.type);
  const save = (value: unknown) =>
    prop.type === 'title'
      ? ctx.actions.updateRow.mutate({ rowId: row.id, title: String(value ?? '') })
      : ctx.actions.updateRow.mutate({ rowId: row.id, values: { [prop.id]: value } });

  const base = cn(
    'group/cell relative flex w-full items-center gap-1 text-left text-[14px]',
    variant === 'cell'
      ? 'h-full min-h-[33px] px-2 py-1.5 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]'
      : 'min-h-[32px] rounded-md px-2 py-1 hover:bg-hover',
    wrap ? 'items-start' : '',
  );
  const display = (
    <ValueDisplay prop={prop} row={row} members={ctx.members} wrap={wrap || variant === 'panel'} />
  );
  const empty =
    variant === 'panel' &&
    (cellValue(row, prop) === null ||
      cellValue(row, prop) === '' ||
      (Array.isArray(cellValue(row, prop)) && (cellValue(row, prop) as unknown[]).length === 0));

  if (prop.type === 'button')
    return (
      <div className={base}>
        <ButtonCell
          prop={prop}
          row={row}
          actions={ctx.editable || ctx.interactive ? ctx.actions : undefined}
        />
      </div>
    );
  if (prop.type === 'checkbox') {
    return (
      <div className={base}>
        <button
          type="button"
          role="checkbox"
          aria-checked={row.values[prop.id] === true}
          aria-label={prop.name}
          disabled={readonly}
          onClick={() => save(!(row.values[prop.id] === true))}
          className="jt-hit rounded-sm"
          data-testid="cell-checkbox"
        >
          {display}
        </button>
      </div>
    );
  }

  if (readonly) {
    return (
      <div className={base} data-testid="cell" data-property={prop.name}>
        {display}
        {children}
      </div>
    );
  }

  if (INLINE_TYPES.includes(prop.type) && editing) {
    return (
      <InlineInput
        prop={prop}
        initial={cellValue(row, prop)}
        variant={variant}
        seed={seed}
        onDone={(value, commit, viaKey) => {
          refocus.current = Boolean(viaKey);
          setSeed(null);
          setEditing(false);
          if (commit) save(value);
        }}
      />
    );
  }

  const trigger = (
    <div
      role="button"
      tabIndex={0}
      className={cn(base, 'cursor-pointer')}
      ref={triggerRef}
      onClick={() => setEditing(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          setEditing(true);
          return;
        }
        if (variant !== 'cell' || !INLINE_TYPES.includes(prop.type)) return;
        // Wie in Notion: Tippen beginnt die Bearbeitung, Entf/Rücktaste leert die Zelle
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setSeed(e.key);
          setEditing(true);
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          if (cellValue(row, prop) !== null && cellValue(row, prop) !== '')
            save(prop.type === 'title' ? '' : null);
        }
      }}
      // Strg/⌘+C und +V auf der ausgewählten Zelle wie in Notion
      onCopy={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        e.clipboardData.setData('text/plain', cellToText(prop, row));
      }}
      onPaste={(e) => {
        if (e.target !== e.currentTarget) return;
        const value = textToValue(prop, e.clipboardData.getData('text/plain'));
        e.preventDefault();
        if (value === undefined) toast.error(t('pasteMismatch', { name: prop.name }));
        else save(value);
      }}
      data-testid="cell"
      data-property={prop.name}
    >
      {display}
      {empty && <span className="text-fg-subtle">{t('empty')}</span>}
      {children}
    </div>
  );

  if (INLINE_TYPES.includes(prop.type)) return trigger;

  return (
    <Popover open={editing} onOpenChange={setEditing}>
      <PopoverAnchor asChild>{trigger}</PopoverAnchor>
      <PopoverContent
        className="w-[300px] p-0"
        onOpenAutoFocus={(e) => e.preventDefault()}
        data-testid="cell-popover"
      >
        {prop.type === 'relation' && (
          <RelationEditor prop={prop} row={row} onSave={(ids) => save(ids)} />
        )}
        {(prop.type === 'select' || prop.type === 'multi_select' || prop.type === 'status') && (
          <SelectEditor prop={prop} row={row} ctx={ctx} onClose={() => setEditing(false)} />
        )}
        {prop.type === 'date' && (
          <DateEditor
            value={(row.values[prop.id] as DateValue | undefined) ?? null}
            onSave={save}
            format={((prop.config as { dateFormat?: string }).dateFormat ?? 'full') as DateFormat}
            onFormat={
              ctx.editable
                ? (dateFormat) =>
                    ctx.actions.updateProperty.mutate({
                      id: prop.id,
                      config: { ...prop.config, dateFormat },
                    })
                : undefined
            }
            reminderPath={`/databases/${ctx.actions.databaseId}/rows/${row.id}/reminders/${prop.id}`}
          />
        )}
        {prop.type === 'person' && (
          <PersonEditor
            value={(row.values[prop.id] as string[] | undefined) ?? []}
            members={ctx.members}
            onSave={save}
          />
        )}
        {prop.type === 'files' && (
          <FilesEditor
            value={(row.values[prop.id] as FileValue[] | undefined) ?? []}
            workspaceId={ctx.workspaceId}
            onSave={save}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function InlineInput({
  prop,
  initial,
  variant,
  onDone,
  seed,
}: {
  prop: PropertyDto;
  initial: unknown;
  variant: 'cell' | 'panel';
  onDone: (value: unknown, commit: boolean, viaKey?: boolean) => void;
  /** Erstes getipptes Zeichen ersetzt den Inhalt (Tippen in einer ausgewählten Zelle) */
  seed?: string | null;
}) {
  const [draft, setDraft] = useState(
    seed ?? (initial === null || initial === undefined ? '' : String(initial)),
  );
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    el?.focus();
    if (seed) el?.setSelectionRange(el.value.length, el.value.length);
    else el?.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const finish = (commit: boolean, viaKey = false) => {
    if (done.current) return;
    done.current = true;
    if (!commit) return onDone(null, false, viaKey);
    if (prop.type === 'number') {
      const s = draft.trim().replace(',', '.');
      if (s === '') return onDone(null, initial !== null, viaKey);
      const n = Number(s);
      return onDone(Number.isFinite(n) ? n : initial, Number.isFinite(n) && n !== initial, viaKey);
    }
    const value = prop.type === 'title' ? draft : draft.trim() === '' ? null : draft;
    onDone(value, (value ?? '') !== (initial ?? ''), viaKey);
  };
  return (
    <textarea
      ref={ref}
      value={draft}
      rows={1}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          finish(true, true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(false, true);
        }
      }}
      inputMode={prop.type === 'number' ? 'decimal' : undefined}
      className={cn(
        'block w-full resize-none bg-bg-elevated text-[14px] outline-none',
        variant === 'cell'
          ? 'relative z-10 min-h-[33px] px-2 py-1.5 shadow-popover'
          : 'min-h-[32px] rounded-md px-2 py-1 shadow-popover',
        prop.type === 'number' && 'text-right tabular-nums',
      )}
      data-testid="cell-input"
    />
  );
}

function SelectEditor({
  prop,
  row,
  ctx,
  onClose,
}: {
  prop: PropertyDto;
  row: RowDto;
  ctx: CellContext;
  onClose: () => void;
}) {
  const t = useTranslations('database');
  const [q, setQ] = useState('');
  const multi = prop.type === 'multi_select';
  const options = optionsOf(prop);
  const raw = row.values[prop.id];
  const selected: string[] = multi
    ? ((raw as string[] | undefined) ?? [])
    : raw
      ? [String(raw)]
      : [];
  const filtered = options.filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase()));
  const exact = options.some((o) => o.name.toLowerCase() === q.trim().toLowerCase());

  const setValue = (ids: string[]) =>
    ctx.actions.updateRow.mutate({
      rowId: row.id,
      values: { [prop.id]: multi ? ids : (ids[0] ?? null) },
    });
  const toggle = (id: string) => {
    if (multi)
      setValue(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    else {
      setValue(selected[0] === id ? [] : [id]);
      onClose();
    }
  };
  // Neue Optionen und Optionsmenü nur mit "bearbeiten"
  const canCreate = ctx.editable && prop.type !== 'status';
  const create = () => {
    const name = q.trim();
    if (!name || !canCreate) return;
    const colors = [
      'gray',
      'brown',
      'orange',
      'yellow',
      'green',
      'blue',
      'purple',
      'pink',
      'red',
    ] as const;
    const option = { id: crypto.randomUUID(), name, color: colors[options.length % colors.length] };
    ctx.actions.updateProperty.mutate(
      { id: prop.id, config: { ...prop.config, options: [...options, option] } },
      { onSuccess: () => setValue(multi ? [...selected, option.id] : [option.id]) },
    );
    setQ('');
    if (!multi) onClose();
  };
  // Optionen wie in Notion direkt hier umbenennen, umfärben oder löschen
  const editOption = (id: string, patch: Partial<OptionLike>) =>
    ctx.actions.updateProperty.mutate({
      id: prop.id,
      config: {
        ...prop.config,
        options: options.map((o) => (o.id === id ? { ...o, ...patch } : o)),
      },
    });
  const deleteOption = (id: string) => {
    ctx.actions.updateProperty.mutate({
      id: prop.id,
      config: { ...prop.config, options: options.filter((o) => o.id !== id) },
    });
    if (selected.includes(id)) setValue(selected.filter((x) => x !== id));
  };
  const groups =
    prop.type === 'status'
      ? (['todo', 'in_progress', 'complete'] as const).map((g) => ({
          key: g,
          label: t(`statusGroups.${g}`),
          options: filtered.filter((o) => o.group === g),
        }))
      : [{ key: 'all', label: '', options: filtered }];

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-border bg-hover px-2 py-1.5">
        {selected.map((id) => {
          const o = options.find((x) => x.id === id);
          return o ? (
            <OptionChip key={id} name={o.name} color={o.color} onRemove={() => toggle(id)} />
          ) : null;
        })}
        <input
          autoFocus={autoFocusSearch()}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (filtered[0] && (exact || !canCreate)) toggle(filtered[0].id);
              else if (!exact) create();
            }
          }}
          placeholder={canCreate ? t('searchOrCreate') : t('searchOption')}
          className="min-w-[80px] flex-1 bg-transparent text-[14px] outline-none"
          data-testid="option-search"
        />
      </div>
      <div className="max-h-[260px] overflow-y-auto p-1">
        {canCreate && filtered.length > 0 && (
          <div className="px-2 pb-1 pt-1.5 text-[12px] font-medium text-fg-subtle">
            {t('selectOrCreate')}
          </div>
        )}
        {groups.map((g) => (
          <div key={g.key}>
            {g.label && (
              <div className="px-2 pb-1 pt-1.5 text-[12px] text-fg-subtle">{g.label}</div>
            )}
            {g.options.map((o) => (
              <div
                key={o.id}
                className="group/opt flex h-8 w-full items-center gap-1 rounded-md pr-1 hover:bg-hover has-[[data-state=open]]:bg-hover"
              >
                <button
                  type="button"
                  onClick={() => toggle(o.id)}
                  className="flex h-8 min-w-0 flex-1 items-center gap-2 px-2 text-left"
                  data-testid="option"
                >
                  <OptionChip name={o.name} color={o.color} dot={prop.type === 'status'} />
                  {selected.includes(o.id) && <Check className="ml-auto size-4 text-fg-muted" />}
                </button>
                {ctx.editable && (
                  <OptionMenu
                    option={o}
                    onChange={(patch) => editOption(o.id, patch)}
                    onDelete={() => deleteOption(o.id)}
                    canDelete={!(prop.type === 'status' && options.length <= 1)}
                    className="opacity-0 focus-visible:opacity-100 group-hover/opt:opacity-100 data-[state=open]:opacity-100 touch:opacity-100"
                  />
                )}
              </div>
            ))}
          </div>
        ))}
        {q.trim() && !exact && canCreate && (
          <button
            type="button"
            onClick={create}
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover"
          >
            <Plus className="size-4" />
            {t('createOption')} <OptionChip name={q.trim()} />
          </button>
        )}
        {!filtered.length && !q.trim() && (
          <div className="px-2 py-1.5 text-[13px] text-fg-subtle">{t('noOptions')}</div>
        )}
      </div>
    </div>
  );
}

function localInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function DateEditor({
  value,
  onSave,
  format,
  onFormat,
  reminderPath,
}: {
  value: DateValue | null;
  onSave: (v: unknown) => void;
  format: DateFormat;
  onFormat?: (f: DateFormat) => void;
  reminderPath: string;
}) {
  const t = useTranslations('database');
  const qc = useQueryClient();
  const reminder = useQuery({
    queryKey: ['reminder', reminderPath],
    queryFn: () => apiGet<ReminderDto>(reminderPath),
  });
  const setReminder = useMutation({
    mutationFn: (offset: ReminderOffset | null) =>
      apiPut<ReminderDto>(reminderPath, {
        offset,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    onSuccess: (r) => qc.setQueryData(['reminder', reminderPath], r),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const locale = useLocale();
  const [hasTime, setHasTime] = useState(value?.hasTime ?? false);
  const [withEnd, setWithEnd] = useState(Boolean(value?.end));
  const toInput = (s: string | null | undefined, time = hasTime) =>
    !s ? '' : time ? (s.length > 10 ? localInput(s) : `${s}T09:00`) : s.slice(0, 10);
  const [start, setStart] = useState(toInput(value?.start));
  const [end, setEnd] = useState(toInput(value?.end));
  /** Welches Feld ein Klick im Kalender setzt (wie in Notion: erst Beginn, dann Ende) */
  const [target, setTarget] = useState<'start' | 'end'>('start');

  const commit = (s: string, e: string, time: boolean, endOn: boolean) => {
    if (!s) return onSave(null);
    const fmt = (x: string) => (time ? new Date(x).toISOString() : x);
    const endVal = endOn && e ? fmt(e) : null;
    const startVal = fmt(s);
    // Ende vor Beginn: Ende verwerfen statt Fehler
    const okEnd = endVal && new Date(endVal) >= new Date(startVal) ? endVal : null;
    onSave({
      start: startVal,
      end: okEnd,
      hasTime: time,
      timeZone: time ? Intl.DateTimeFormat().resolvedOptions().timeZone : null,
    });
  };
  const withDay = (cur: string, day: string) =>
    hasTime ? `${day}T${cur.slice(11, 16) || '09:00'}` : day;
  const setField = (which: 'start' | 'end', next: string) => {
    if (which === 'start') {
      setStart(next);
      commit(next, end, hasTime, withEnd);
    } else {
      setEnd(next);
      commit(start, next, hasTime, true);
    }
  };
  const pick = (day: string) => {
    if (target === 'end' && withEnd) {
      // Ende vor Beginn gewählt: Beginn und Ende tauschen
      if (start && day < start.slice(0, 10)) {
        const s = withDay(start, day);
        const e = withDay(end || start, start.slice(0, 10));
        setStart(s);
        setEnd(e);
        commit(s, e, hasTime, true);
      } else setField('end', withDay(end || start, day));
      setTarget('start');
    } else {
      setField('start', withDay(start, day));
      if (withEnd) setTarget('end');
    }
  };

  const field = (which: 'start' | 'end') => {
    const cur = which === 'start' ? start : end;
    return (
      <div
        className={cn(
          'flex h-8 min-w-0 flex-1 items-center rounded-lg border bg-bg text-[14px] transition-shadow',
          target === which && (withEnd || which === 'start')
            ? 'border-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_18%,transparent)]'
            : 'border-border',
        )}
      >
        <DayInput
          value={cur.slice(0, 10)}
          locale={locale}
          autoFocus={which === 'start' && autoFocusSearch()}
          onFocus={() => setTarget(which)}
          onCommit={(day) => setField(which, withDay(cur || start, day))}
          ariaLabel={which === 'start' ? t('startDate') : t('endDate')}
          testId={which === 'start' ? 'date-start' : 'date-end'}
        />
        {hasTime && (
          <TimeInput
            value={cur.slice(11, 16)}
            onFocus={() => setTarget(which)}
            onCommit={(time) =>
              setField(which, `${(cur || start || dayKey(new Date())).slice(0, 10)}T${time}`)
            }
            ariaLabel={t('time')}
          />
        )}
      </div>
    );
  };

  return (
    <div className="flex w-[268px] flex-col p-2 text-[14px]" data-testid="date-editor">
      <div className="flex flex-col gap-1.5">
        {field('start')}
        {withEnd && field('end')}
      </div>
      <Calendar
        className="mt-2"
        value={start ? start.slice(0, 10) : null}
        rangeEnd={withEnd && end ? end.slice(0, 10) : null}
        onSelect={pick}
      />
      <div className="my-1.5 h-px bg-border" />
      <label className="flex h-8 cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 hover:bg-hover">
        {t('endDate')}
        <Switch
          checked={withEnd}
          onCheckedChange={(on) => {
            setWithEnd(on);
            setTarget(on ? 'end' : 'start');
            const e = on && !end ? start : end;
            if (on && !end) setEnd(start);
            commit(start, e, hasTime, on);
          }}
          data-testid="date-end-toggle"
        />
      </label>
      <label className="flex h-8 cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 hover:bg-hover">
        {t('includeTimeLong')}
        <Switch
          checked={hasTime}
          onCheckedChange={(time) => {
            const s = convert(start, time);
            const e = convert(end, time);
            setHasTime(time);
            setStart(s);
            setEnd(e);
            commit(s, e, time, withEnd);
          }}
          data-testid="date-time-toggle"
        />
      </label>
      <SubMenu
        label={t('dateFormat')}
        value={t(`dateFormats.${format}`)}
        testId="date-format"
        disabled={!onFormat}
        options={DATE_FORMAT_MENU.map((f) => ({ id: f, label: t(`dateFormats.${f}`) }))}
        current={format}
        onPick={(f) => onFormat?.(f as DateFormat)}
      />
      <SubMenu
        label={t('remind')}
        value={t(
          reminder.data?.offset
            ? `reminders.${hasTime ? 'time' : 'day'}.${reminder.data.offset}`
            : 'reminders.none',
        )}
        testId="date-reminder"
        options={[
          { id: 'none', label: t('reminders.none') },
          ...(hasTime ? TIME_REMINDERS : DAY_REMINDERS).map((o) => ({
            id: o,
            label: t(`reminders.${hasTime ? 'time' : 'day'}.${o}`),
          })),
        ]}
        current={reminder.data?.offset ?? 'none'}
        onPick={(o) => {
          // Beim ersten Setzen Push einschalten (Erlaubnis nur mit Nutzergeste möglich)
          if (o !== 'none' && pushSupported() && Notification.permission === 'default') {
            void enablePush().catch(() => undefined);
          }
          setReminder.mutate(o === 'none' ? null : (o as ReminderOffset));
        }}
      />
      <div className="my-1.5 h-px bg-border" />
      <button
        type="button"
        onClick={() => {
          setStart('');
          setEnd('');
          onSave(null);
        }}
        className="flex h-8 items-center gap-2 rounded-md px-1.5 text-left text-fg-muted hover:bg-hover"
      >
        <Trash2 className="size-4" />
        {t('clear')}
      </button>
      <div className="mt-1 flex items-start gap-2 px-1.5 pb-0.5 text-[12px] leading-snug text-fg-subtle">
        <BellRing className="mt-px size-3.5 shrink-0" />
        {t('reminders.hint')}
      </div>
    </div>
  );
}

/** Zeile mit Wert und Pfeil, die rechts daneben eine Auswahlliste öffnet (wie in Notion). */
function SubMenu({
  label,
  value,
  options,
  current,
  onPick,
  disabled,
  testId,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  current: string;
  onPick: (id: string) => void;
  disabled?: boolean;
  testId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className="flex h-8 items-center gap-2 rounded-md px-1.5 text-left hover:bg-hover disabled:opacity-60 data-[state=open]:bg-hover"
          data-testid={testId}
        >
          <span className="flex-1">{label}</span>
          <span className="max-w-[130px] truncate text-[13px] text-fg-subtle">{value}</span>
          <ChevronRight className="size-3.5 shrink-0 text-fg-subtle" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={6}
        className="w-[250px] p-1"
        data-testid={`${testId}-menu`}
      >
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => {
              onPick(o.id);
              setOpen(false);
            }}
            className={cn(
              'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover',
              o.id === current && 'bg-hover',
            )}
            data-testid={`${testId}-option`}
            data-value={o.id}
          >
            <span className="flex-1 truncate">{o.label}</span>
            {o.id === current && <Check className="size-4 text-fg-muted" />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** Datum tippen ("4.12.2026"); übernommen bei Enter oder beim Verlassen. */
function DayInput({
  value,
  locale,
  autoFocus,
  onFocus,
  onCommit,
  ariaLabel,
  testId,
}: {
  value: string;
  locale: string;
  autoFocus?: boolean;
  onFocus: () => void;
  onCommit: (day: string) => void;
  ariaLabel: string;
  testId: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value ? formatDayInput(value, locale) : '');
  const done = () => {
    if (text !== null) {
      const d = parseDayInput(text, locale);
      if (d) onCommit(d);
    }
    setText(null);
  };
  return (
    <input
      autoFocus={autoFocus}
      value={shown}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => {
        onFocus();
        e.currentTarget.select();
      }}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          done();
        }
      }}
      aria-label={ariaLabel}
      className="h-full min-w-0 flex-1 bg-transparent px-2 outline-none"
      data-testid={testId}
    />
  );
}

/** Uhrzeit tippen ("14:30", "1430", "9"). */
function TimeInput({
  value,
  onFocus,
  onCommit,
  ariaLabel,
}: {
  value: string;
  onFocus: () => void;
  onCommit: (time: string) => void;
  ariaLabel: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const done = () => {
    if (text !== null) {
      const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(text.trim());
      if (m && Number(m[1]) < 24 && Number(m[2] ?? 0) < 60)
        onCommit(`${m[1]!.padStart(2, '0')}:${m[2] ?? '00'}`);
    }
    setText(null);
  };
  return (
    <input
      value={text ?? value}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => {
        onFocus();
        e.currentTarget.select();
      }}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          done();
        }
      }}
      aria-label={ariaLabel}
      className="h-full w-[52px] border-l border-border bg-transparent px-2 text-center tabular-nums outline-none"
      data-testid="date-time"
    />
  );
}

function convert(s: string, toTime: boolean): string {
  if (!s) return '';
  if (toTime) return s.length === 10 ? `${s}T09:00` : s;
  return s.slice(0, 10);
}

function PersonEditor({
  value,
  members,
  onSave,
}: {
  value: string[];
  members: MemberDto[];
  onSave: (v: unknown) => void;
}) {
  const t = useTranslations('database');
  const [q, setQ] = useState('');
  const list = members.filter((m) => m.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="flex flex-col">
      <input
        autoFocus={autoFocusSearch()}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('searchPeople')}
        className="border-b border-border bg-hover px-3 py-2 text-[14px] outline-none"
      />
      <div className="max-h-[240px] overflow-y-auto p-1">
        {list.map((m) => {
          const on = value.includes(m.userId);
          return (
            <button
              key={m.userId}
              type="button"
              onClick={() =>
                onSave(on ? value.filter((x) => x !== m.userId) : [...value, m.userId])
              }
              className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-hover"
              data-testid="person-option"
            >
              <PersonChip name={m.name} guest={m.guest} />
              {on && <Check className="ml-auto size-4 text-fg-muted" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FilesEditor({
  value,
  workspaceId,
  onSave,
}: {
  value: FileValue[];
  workspaceId: string;
  onSave: (v: unknown) => void;
}) {
  const t = useTranslations('database');
  const [url, setUrl] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const addLink = () => {
    const u = url.trim();
    if (!/^https?:\/\//i.test(u)) return toast.error(t('invalidUrl'));
    onSave([...value, { type: 'external', url: u, name: u.split('/').pop() || u }]);
    setUrl('');
  };
  const upload = async (file: File) => {
    const body = new FormData();
    body.append('file', file);
    try {
      const f = await api<{ id: string }>(`/workspaces/${workspaceId}/files`, {
        method: 'POST',
        body,
      });
      onSave([...value, { type: 'file', fileId: f.id, name: file.name.slice(0, 255) }]);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <div className="flex flex-col gap-1 p-2 text-[14px]">
      {value.map((f, i) => (
        <div key={i} className="flex h-8 items-center gap-2 rounded-md px-1 hover:bg-hover">
          <Paperclip className="size-4 text-fg-muted" />
          <a
            href={f.type === 'external' ? f.url : `/api/files/${f.fileId}`}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="flex-1 truncate"
          >
            {f.name}
          </a>
          <ExternalLink className="size-3.5 text-fg-subtle" />
          <button
            type="button"
            aria-label={t('remove')}
            onClick={() => onSave(value.filter((_, j) => j !== i))}
            className="rounded p-0.5 hover:bg-active"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
      <div className="flex gap-1">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addLink()}
          placeholder={t('pasteLink')}
          className="h-8 min-w-0 flex-1 rounded-md border border-border bg-bg px-2"
        />
        <button type="button" onClick={addLink} className="rounded-md px-2 hover:bg-hover">
          {t('add')}
        </button>
      </div>
      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        className="flex h-8 items-center gap-2 rounded-md px-1 text-fg-muted hover:bg-hover"
      >
        <Upload className="size-4" />
        {t('uploadImage')}
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

/** Phase 9: Button-Property: Klick löst die zugeordnete Automatisierung für die Zeile aus. */
export function ButtonCell({
  prop,
  row,
  actions,
}: {
  prop: PropertyDto;
  row: RowDto;
  actions?: DatabaseActions;
}) {
  const t = useTranslations('automations');
  const cfg = prop.config as { label?: string; automationId?: string | null };
  const [busy, setBusy] = useState(false);
  const label = cfg.label?.trim() || prop.name;
  if (!cfg.automationId)
    return <span className="truncate text-[12px] text-fg-subtle">{t('buttonUnassigned')}</span>;
  return (
    <button
      type="button"
      disabled={!actions || busy}
      onClick={(e) => {
        e.stopPropagation();
        if (!actions) return;
        setBusy(true);
        actions.clickButton.mutate(
          { rowId: row.id, propertyId: prop.id },
          { onSettled: () => setBusy(false) },
        );
      }}
      className="h-6 max-w-full truncate rounded-md border border-border bg-bg px-2 text-[12px] font-medium shadow-sm hover:bg-hover disabled:opacity-60"
      data-testid="row-button"
      data-property={prop.name}
    >
      {label}
    </button>
  );
}
