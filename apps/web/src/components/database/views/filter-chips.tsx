'use client';

import {
  type FilterCondition,
  type FilterGroup,
  type MemberDto,
  type PropertyDto,
  type SortSpec,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ListFilter, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import {
  conditionSummary,
  countConditions,
  defaultCondition,
  FilterEditor,
  filterable,
  SingleConditionEditor,
  SortEditor,
} from '../filter-editor';
import { PROPERTY_ICONS } from '../property-meta';
import { autoFocusSearch } from '@/lib/touch';

/**
 * Zweite Zeile unter den Ansichts-Reitern wie in Notion: ein Chip für die Sortierung,
 * je ein Chip pro Filterregel (oder "N Regeln" bei Gruppen) und "+ Filter".
 */
export function FilterChips({
  props,
  members,
  filter,
  sorts,
  editable,
  onFilter,
  onSorts,
}: {
  props: PropertyDto[];
  members: MemberDto[];
  filter: FilterGroup | null;
  sorts: SortSpec[];
  editable: boolean;
  onFilter: (f: FilterGroup | null) => void;
  onSorts: (s: SortSpec[]) => void;
}) {
  const t = useTranslations('database');
  const root: FilterGroup = filter ?? { type: 'group', op: 'and', children: [] };
  // Einfache Filter (nur UND, keine Gruppen) bekommen je Regel einen Chip
  const simple = root.op === 'and' && root.children.every((c) => c.type === 'condition');
  const set = (children: FilterGroup['children']) =>
    onFilter(children.length ? { ...root, children } : null);
  const byId = (id: string) => props.find((p) => p.id === id);
  const firstSort = sorts[0] ? byId(sorts[0].propertyId) : undefined;

  return (
    <div
      className="flex min-h-[40px] flex-wrap items-center gap-1.5 border-b border-border py-1.5"
      data-testid="filter-chips"
    >
      {sorts.length > 0 && (
        <Chip
          testId="sort-chip"
          icon={
            sorts.length === 1 && sorts[0]!.direction === 'desc' ? (
              <ArrowDown className="size-3.5" />
            ) : sorts.length === 1 ? (
              <ArrowUp className="size-3.5" />
            ) : (
              <ArrowUpDown className="size-3.5" />
            )
          }
          label={
            sorts.length === 1 ? (firstSort?.name ?? '') : t('chips.sorts', { count: sorts.length })
          }
          disabled={!editable}
        >
          <SortEditor props={props} sorts={sorts} onChange={onSorts} />
        </Chip>
      )}
      {sorts.length > 0 && root.children.length > 0 && <span className="h-5 w-px bg-border" />}
      {simple ? (
        (root.children as FilterCondition[]).map((c, i) => {
          const s = conditionSummary(c, byId(c.propertyId), members, t as (k: string) => string);
          return (
            <Chip
              key={`${c.propertyId}-${i}`}
              testId="filter-chip"
              icon={<PropertyChipIcon prop={byId(c.propertyId)} />}
              label={
                <>
                  <span>{s.name}</span>
                  {s.value && <span className="font-normal">: {s.value}</span>}
                </>
              }
              disabled={!editable}
            >
              {(close) => (
                <SingleConditionEditor
                  props={props}
                  members={members}
                  cond={c}
                  onChange={(nc) => set(root.children.map((x, j) => (j === i ? nc : x)))}
                  onRemove={() => {
                    close();
                    set(root.children.filter((_, j) => j !== i));
                  }}
                />
              )}
            </Chip>
          );
        })
      ) : (
        <Chip
          testId="filter-chip"
          icon={<ListFilter className="size-3.5" />}
          label={t('chips.rules', { count: countConditions(root) })}
          disabled={!editable}
        >
          <FilterEditor props={props} members={members} filter={filter} onChange={onFilter} />
        </Chip>
      )}
      {editable && (
        <AddFilter
          props={props}
          onPick={(p) => set([...root.children, defaultCondition(p)])}
          advanced={
            <FilterEditor props={props} members={members} filter={filter} onChange={onFilter} />
          }
        />
      )}
    </div>
  );
}

function PropertyTypeIcon({ type, className }: { type: PropertyDto['type']; className?: string }) {
  const Icon = PROPERTY_ICONS[type] ?? ListFilter;
  return <Icon className={className} />;
}

function PropertyChipIcon({ prop }: { prop: PropertyDto | undefined }) {
  if (!prop) return <ListFilter className="size-3.5" />;
  return <PropertyTypeIcon type={prop.type} className="size-3.5" />;
}

/** Abgerundeter, leicht blauer Chip mit Popover, wie in Notion */
function Chip({
  icon,
  label,
  disabled,
  testId,
  children,
}: {
  icon: ReactNode;
  label: ReactNode;
  disabled?: boolean;
  testId?: string;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          className={cn(
            'flex h-6 max-w-[260px] items-center gap-1 rounded-full border px-2 text-[13px] font-medium',
            'border-[rgba(35,131,226,0.35)] bg-[rgba(35,131,226,0.07)] text-accent hover:bg-[rgba(35,131,226,0.14)]',
            disabled && 'cursor-default',
          )}
          data-testid={testId}
        >
          {icon}
          <span className="flex min-w-0 truncate">{label}</span>
          <ChevronDown className="size-3 shrink-0 opacity-70" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-0">
        {typeof children === 'function' ? children(() => setOpen(false)) : children}
      </PopoverContent>
    </Popover>
  );
}

function AddFilter({
  props,
  onPick,
  advanced,
}: {
  props: PropertyDto[];
  onPick: (p: PropertyDto) => void;
  /** Voller Filtereditor (Gruppen, ODER) */
  advanced: ReactNode;
}) {
  const t = useTranslations('database');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const list = filterable(props).filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setQ('');
          setShowAdvanced(false);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[13px] text-fg-subtle hover:bg-hover"
          data-testid="chips-add-filter"
        >
          <Plus className="size-3.5" />
          {t('chips.filter')}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn('p-1', !showAdvanced && 'w-[240px]')}>
        {showAdvanced ? (
          advanced
        ) : (
          <>
            <input
              autoFocus={autoFocusSearch()}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('chips.filterBy')}
              className="mb-1 h-7 w-full rounded-md border border-border bg-bg px-2 text-[13px] outline-none focus:border-accent"
            />
            <div className="max-h-[280px] overflow-y-auto">
              {list.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onPick(props.find((x) => x.id === p.id) ?? p);
                  }}
                  className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover"
                  data-testid="chips-filter-property"
                >
                  <PropertyTypeIcon type={p.type} className="size-4 text-fg-muted" />
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAdvanced(true)}
              className="mt-1 flex h-7 w-full items-center gap-2 rounded-md border-t border-border px-2 text-left text-[13px] text-fg-muted hover:bg-hover"
              data-testid="chips-advanced-filter"
            >
              <ListFilter className="size-4" />
              {t('chips.advanced')}
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
