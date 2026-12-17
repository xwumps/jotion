'use client';

import {
  CREATABLE_PROPERTY_TYPES,
  NUMBER_DISPLAYS,
  NUMBER_FORMATS,
  OPTION_COLORS,
  type CalculationFn,
  type CreatablePropertyType,
  type DatabaseSearchResultDto,
  type NumberConfig,
  type NumberDisplay,
  type OptionColor,
  type PropertyDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  ArrowDownWideNarrow,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpWideNarrow,
  Check,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Filter,
  Pin,
  Plus,
  Sigma,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { OptionChip } from './cells';
import { OptionMenu } from './option-menu';
import { optionsOf, optionStyle, PROPERTY_ICONS } from './property-meta';
import { Select } from '@/components/ui/select';
import { apiGet } from '@/lib/api-client';

function Item({
  icon: Icon,
  children,
  onClick,
  destructive,
  right,
  testId,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  children: ReactNode;
  onClick?: () => void;
  destructive?: boolean;
  right?: ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover',
        destructive && 'text-[var(--c-red)]',
      )}
      data-testid={testId}
    >
      {Icon && <Icon className="size-4 shrink-0 opacity-80" />}
      <span className="flex-1 truncate">{children}</span>
      {right}
    </button>
  );
}

/** Typliste für neue Spalten und Typwechsel. */
export function TypeList({
  current,
  onPick,
  simpleOnly,
}: {
  current?: string;
  onPick: (t: CreatablePropertyType) => void;
  /** Ohne Relation, Rollup und Formel (die brauchen erst Einstellungen) */
  simpleOnly?: boolean;
}) {
  const t = useTranslations('database');
  return (
    <div className="max-h-[320px] overflow-y-auto p-1" data-testid="type-list">
      {CREATABLE_PROPERTY_TYPES.filter(
        (type) => (!current && !simpleOnly) || !['relation', 'rollup', 'formula'].includes(type),
      ).map((type) => (
        <Item
          key={type}
          icon={PROPERTY_ICONS[type]}
          onClick={() => onPick(type)}
          right={current === type ? <span className="text-fg-subtle">✓</span> : null}
          testId={`type-${type}`}
        >
          {t(`types.${type}`)}
        </Item>
      ))}
    </div>
  );
}

export interface PropertyMenuActions {
  rename: (name: string) => void;
  changeType: (type: CreatablePropertyType) => void;
  updateConfig: (config: Record<string, unknown>) => void;
  sort: (direction: 'asc' | 'desc') => void;
  filter: () => void;
  hide: () => void;
  freeze: () => void;
  insert: (side: 'left' | 'right') => void;
  remove: () => void;
  undoConversion: () => void;
  /** Relation, Rollup oder Formel bearbeiten */
  configure?: () => void;
  /** Berechnung unter der Spalte (nur Tabelle) */
  calculation?: {
    current: CalculationFn | undefined;
    options: CalculationFn[];
    set: (fn: CalculationFn | null) => void;
  };
}

/** Menü einer Spalte (Kopfzeile der Tabelle). */
export function PropertyMenu({
  prop,
  canEditSchema,
  frozen,
  actions,
}: {
  prop: PropertyDto;
  canEditSchema: boolean;
  frozen: boolean;
  actions: PropertyMenuActions;
}) {
  const t = useTranslations('database');
  const [page, setPage] = useState<'main' | 'type' | 'options' | 'calc'>('main');
  const [name, setName] = useState(prop.name);
  const isTitle = prop.type === 'title';
  const hasOptions = ['select', 'multi_select', 'status'].includes(prop.type);

  const calc = actions.calculation;
  if (page === 'calc' && calc)
    return (
      <div className="w-[240px] pb-1">
        <Back onClick={() => setPage('main')}>{t('calc.calculate')}</Back>
        <div className="max-h-[300px] overflow-y-auto px-1">
          {[null, ...calc.options].map((fn) => (
            <Item
              key={fn ?? 'none'}
              onClick={() => {
                calc.set(fn);
                setPage('main');
              }}
              right={
                (calc.current ?? null) === fn ? <Check className="size-4 text-fg-muted" /> : null
              }
              testId={fn ? `menu-calc-${fn}` : 'menu-calc-none'}
            >
              {fn ? t(`calc.fn.${fn}`) : t('calc.none')}
            </Item>
          ))}
        </div>
      </div>
    );

  if (page === 'type')
    return (
      <div className="w-[240px]">
        <Back onClick={() => setPage('main')}>{t('propertyMenu.type')}</Back>
        <TypeList
          current={prop.type}
          onPick={(type) => {
            if (type !== prop.type) actions.changeType(type);
            setPage('main');
          }}
        />
      </div>
    );
  if (page === 'options')
    return (
      <div className="w-[280px]">
        <Back onClick={() => setPage('main')}>{t('propertyMenu.options')}</Back>
        {(prop.type === 'select' || prop.type === 'multi_select') && (
          <OptionsSource
            prop={prop}
            onChange={(optionsFrom) => actions.updateConfig({ ...prop.config, optionsFrom })}
          />
        )}
        <OptionsEditor
          prop={prop}
          onChange={(options) => actions.updateConfig({ ...prop.config, options })}
        />
      </div>
    );

  return (
    <div className="w-[260px] p-1" data-testid="property-menu">
      {canEditSchema && (
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== prop.name && actions.rename(name.trim())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (name.trim() && name !== prop.name) actions.rename(name.trim());
            }
          }}
          aria-label={t('propertyMenu.name')}
          className="mb-1 h-8 w-full rounded-md border border-border bg-bg px-2 text-[14px] outline-none focus:border-accent"
          data-testid="property-name"
        />
      )}
      {canEditSchema && !isTitle && !['relation', 'rollup', 'formula'].includes(prop.type) && (
        <Item
          icon={PROPERTY_ICONS[prop.type]}
          onClick={() => setPage('type')}
          right={<ChevronRight className="size-4 text-fg-subtle" />}
          testId="property-type"
        >
          {t('propertyMenu.type')}: {t(`types.${prop.type}`)}
        </Item>
      )}
      {canEditSchema &&
        actions.configure &&
        ['relation', 'rollup', 'formula'].includes(prop.type) && (
          <Item
            icon={PROPERTY_ICONS[prop.type]}
            onClick={actions.configure}
            testId="property-configure"
          >
            {t(`setup.edit.${prop.type}`)}
          </Item>
        )}
      {canEditSchema && hasOptions && (
        <Item
          icon={Plus}
          onClick={() => setPage('options')}
          testId="menu-options"
          right={<ChevronRight className="size-4 text-fg-subtle" />}
        >
          {t('propertyMenu.options')}
        </Item>
      )}
      {canEditSchema && prop.type === 'number' && (
        <label className="flex h-8 items-center gap-2 px-2 text-[14px]">
          <span className="flex-1">{t('propertyMenu.numberFormat')}</span>
          <Select
            value={(prop.config as { format?: string }).format ?? 'number'}
            onChange={(e) => actions.updateConfig({ ...prop.config, format: e.target.value })}
            className="h-7 rounded-md border border-border bg-bg px-1 text-[13px]"
            data-testid="number-format"
          >
            {NUMBER_FORMATS.map((f) => (
              <option key={f} value={f}>
                {t(`numberFormats.${f}`)}
              </option>
            ))}
          </Select>
        </label>
      )}
      {canEditSchema && prop.type === 'number' && (
        <NumberDisplaySettings
          config={prop.config as NumberConfig}
          onChange={(patch) => actions.updateConfig({ ...prop.config, ...patch })}
        />
      )}
      {canEditSchema && prop.type === 'unique_id' && (
        <label className="flex h-8 items-center gap-2 px-2 text-[14px]">
          <span className="flex-1">{t('propertyMenu.prefix')}</span>
          <input
            defaultValue={(prop.config as { prefix?: string | null }).prefix ?? ''}
            maxLength={10}
            onBlur={(e) =>
              actions.updateConfig({ prefix: e.target.value.replace(/[^A-Za-z0-9]/g, '') || null })
            }
            className="h-7 w-[90px] rounded-md border border-border bg-bg px-1 text-[13px]"
          />
        </label>
      )}
      <div className="my-1 h-px bg-border" />
      <Item icon={ArrowUpWideNarrow} onClick={() => actions.sort('asc')} testId="sort-asc">
        {t('propertyMenu.sortAsc')}
      </Item>
      <Item icon={ArrowDownWideNarrow} onClick={() => actions.sort('desc')} testId="sort-desc">
        {t('propertyMenu.sortDesc')}
      </Item>
      <Item icon={Filter} onClick={actions.filter}>
        {t('propertyMenu.filter')}
      </Item>
      {calc && (
        <Item
          icon={Sigma}
          onClick={() => setPage('calc')}
          right={
            <span className="flex items-center gap-1 text-[13px] text-fg-subtle">
              {calc.current ? t(`calc.fn.${calc.current}`) : t('calc.none')}
              <ChevronRight className="size-3.5" />
            </span>
          }
          testId="property-calc"
        >
          {t('calc.calculate')}
        </Item>
      )}
      <div className="my-1 h-px bg-border" />
      <Item icon={Pin} onClick={actions.freeze}>
        {frozen ? t('propertyMenu.unfreeze') : t('propertyMenu.freeze')}
      </Item>
      {!isTitle && (
        <Item icon={EyeOff} onClick={actions.hide} testId="property-hide">
          {t('propertyMenu.hide')}
        </Item>
      )}
      {canEditSchema && (
        <>
          <Item icon={ArrowLeftToLine} onClick={() => actions.insert('left')}>
            {t('propertyMenu.insertLeft')}
          </Item>
          <Item icon={ArrowRightToLine} onClick={() => actions.insert('right')}>
            {t('propertyMenu.insertRight')}
          </Item>
          {!isTitle && (
            <Item icon={Undo2} onClick={actions.undoConversion}>
              {t('propertyMenu.undoType')}
            </Item>
          )}
          {!isTitle && (
            <Item icon={Trash2} destructive onClick={actions.remove} testId="property-delete">
              {t('propertyMenu.delete')}
            </Item>
          )}
        </>
      )}
    </div>
  );
}

function Back({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-9 w-full items-center gap-1 border-b border-border px-2 text-[13px] font-medium text-fg-muted hover:bg-hover"
    >
      <ChevronLeft className="size-4" />
      {children}
    </button>
  );
}

/** Optionen umbenennen, einfärben, löschen (Select, Multi-Select, Status). */
function OptionsEditor({
  prop,
  onChange,
}: {
  prop: PropertyDto;
  onChange: (options: ReturnType<typeof optionsOf>) => void;
}) {
  const t = useTranslations('database');
  const options = optionsOf(prop);
  const [newName, setNewName] = useState('');
  const isStatus = prop.type === 'status';
  const update = (i: number, patch: Partial<(typeof options)[number]>) =>
    onChange(options.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  return (
    <div
      className="flex max-h-[360px] flex-col gap-1 overflow-y-auto p-2"
      data-testid="options-editor"
    >
      {options.map((o, i) => (
        <div key={o.id} className="flex items-center gap-1.5">
          <span
            className="size-4 shrink-0 rounded-[5px] border border-[color-mix(in_srgb,var(--fg)_10%,transparent)]"
            style={optionStyle(o.color)}
            aria-hidden
          />
          <input
            key={o.name}
            defaultValue={o.name}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value !== o.name &&
              update(i, { name: e.target.value.trim() })
            }
            className="h-7 min-w-0 flex-1 rounded-md border border-border bg-bg px-1.5 text-[13px]"
            aria-label={t('propertyMenu.optionName')}
          />
          <OptionMenu
            option={o}
            onChange={(patch) => update(i, patch)}
            onDelete={() => onChange(options.filter((_, j) => j !== i))}
            canDelete={!(isStatus && options.length <= 1)}
            className="size-7"
          />
          {isStatus && (
            <Select
              value={o.group}
              onChange={(e) => update(i, { group: e.target.value })}
              className="h-7 rounded-md border border-border bg-bg px-1 text-[12px]"
              aria-label={t('propertyMenu.group')}
            >
              {(['todo', 'in_progress', 'complete'] as const).map((g) => (
                <option key={g} value={g}>
                  {t(`statusGroups.${g}`)}
                </option>
              ))}
            </Select>
          )}
        </div>
      ))}
      <form
        method="post"
        className="flex gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          const name = newName.trim();
          if (!name || options.some((o) => o.name.toLowerCase() === name.toLowerCase())) return;
          onChange([
            ...options,
            {
              id: crypto.randomUUID(),
              name,
              color: 'default',
              ...(isStatus ? { group: 'todo' } : {}),
            },
          ]);
          setNewName('');
        }}
      >
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={t('propertyMenu.newOption')}
          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-bg px-1.5 text-[13px]"
        />
        <button type="submit" className="rounded-md px-2 text-[13px] hover:bg-hover">
          <Plus className="size-3.5" />
        </button>
      </form>
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-1">
          {options.map((o) => (
            <OptionChip key={o.id} name={o.name} color={o.color} />
          ))}
        </div>
      )}
    </div>
  );
}

/** "Anzeigen als" für Zahlen wie in Notion: Zahl, Balken oder Ring mit Farbe und Teiler. */
function NumberDisplaySettings({
  config,
  onChange,
}: {
  config: NumberConfig;
  onChange: (patch: Partial<NumberConfig>) => void;
}) {
  const t = useTranslations('database');
  const display = config.display ?? 'number';
  const selectCls = 'h-7 rounded-md border border-border bg-bg px-1 text-[13px]';
  return (
    <>
      <label className="flex h-8 items-center gap-2 px-2 text-[14px]">
        <span className="flex-1">{t('propertyMenu.numberDisplay')}</span>
        <Select
          value={display}
          onChange={(e) => onChange({ display: e.target.value as NumberDisplay })}
          className={selectCls}
          data-testid="number-display"
        >
          {NUMBER_DISPLAYS.map((d) => (
            <option key={d} value={d}>
              {t(`numberDisplays.${d}`)}
            </option>
          ))}
        </Select>
      </label>
      {display !== 'number' && (
        <>
          <label className="flex h-8 items-center gap-2 px-2 text-[14px]">
            <span className="flex-1">{t('propertyMenu.numberColor')}</span>
            <Select
              value={config.displayColor ?? 'green'}
              onChange={(e) => onChange({ displayColor: e.target.value as OptionColor })}
              className={selectCls}
              data-testid="number-display-color"
            >
              {OPTION_COLORS.filter((c) => c !== 'default').map((c) => (
                <option key={c} value={c}>
                  {t(`colors.${c}`)}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex h-8 items-center gap-2 px-2 text-[14px]">
            <span className="flex-1">{t('propertyMenu.divideBy')}</span>
            <input
              type="number"
              min={0}
              step="any"
              defaultValue={config.divideBy ?? 100}
              onBlur={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n > 0 && n !== config.divideBy) onChange({ divideBy: n });
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="h-7 w-[90px] rounded-md border border-border bg-bg px-1 text-[13px]"
              data-testid="number-divide-by"
            />
          </label>
          <label className="flex h-8 items-center gap-2 px-2 text-[14px]">
            <span className="flex-1">{t('propertyMenu.showNumber')}</span>
            <input
              type="checkbox"
              checked={config.showNumber !== false}
              onChange={(e) => onChange({ showNumber: e.target.checked })}
              data-testid="number-show-number"
            />
          </label>
        </>
      )}
    </>
  );
}

/**
 * Optionen aus einer Datenbank: die Zeilentitel der gewählten Datenbank werden zu Optionen und
 * bleiben aktuell (z. B. die Fächerliste als Auswahl in einer anderen Tabelle).
 */
function OptionsSource({
  prop,
  onChange,
}: {
  prop: PropertyDto;
  onChange: (databaseId: string | null) => void;
}) {
  const t = useTranslations('database');
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  const current = (prop.config as { optionsFrom?: string | null }).optionsFrom ?? null;
  const list = useQuery({
    queryKey: ['dbSearch', workspaceId, ''],
    queryFn: () => apiGet<DatabaseSearchResultDto[]>(`/workspaces/${workspaceId}/databases?q=`),
    enabled: !!workspaceId,
  });
  return (
    <label className="flex flex-col gap-1 px-2 pb-2 text-[12px] text-fg-muted">
      {t('propertyMenu.optionsFrom')}
      <Select
        className="h-7 rounded-md border border-border bg-bg px-1 text-[13px] text-fg"
        value={current ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        data-testid="options-from"
      >
        <option value="">{t('propertyMenu.optionsFromNone')}</option>
        {(list.data ?? []).map((d) => (
          <option key={d.id} value={d.id}>
            {d.title || t('untitled')}
          </option>
        ))}
      </Select>
      {current && <span>{t('propertyMenu.optionsFromHint')}</span>}
    </label>
  );
}
