'use client';

import {
  CREATABLE_VIEW_TYPES,
  type DatabaseDto,
  type ViewDto,
  type ViewType,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Copy,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import type { useDatabaseActions } from './use-database';
import { VIEW_ICONS } from './views/view-settings';
import { autoFocusSearch } from '@/lib/touch';

type Actions = ReturnType<typeof useDatabaseActions>;

/** Platz rechts für "N weitere…" und "+" */
const RESERVE = 132;
const GAP = 4;

export function ViewIcon({ type, className }: { type: ViewType; className?: string }) {
  const Icon = VIEW_ICONS[type] ?? Table2;
  return <Icon className={cn('size-4', className)} />;
}

/**
 * Ansichts-Reiter wie in Notion: aktive Ansicht als graue Pille. Passen nicht alle in die
 * Breite, erscheint "N weitere…" mit einer durchsuchbaren, sortierbaren Liste aller Ansichten.
 */
export function ViewTabs({
  db,
  current,
  editable,
  onSelect,
  actions,
  className,
}: {
  db: DatabaseDto;
  current: ViewDto;
  editable: boolean;
  onSelect: (id: string) => void;
  actions: Actions;
  className?: string;
}) {
  const t = useTranslations('database');
  const [renaming, setRenaming] = useState<string | null>(null);
  const views = db.views;
  const canEdit = editable && !db.locked;

  // Breiten der Reiter merken (auch der gerade ausgeblendeten), dann ausrechnen, wie viele passen
  const boxRef = useRef<HTMLDivElement>(null);
  const widths = useRef(new Map<string, number>());
  const [fit, setFit] = useState(views.length);

  const measure = () => {
    const box = boxRef.current;
    if (!box) return;
    box.querySelectorAll<HTMLElement>('[data-view-id]').forEach((el) => {
      widths.current.set(el.dataset.viewId!, el.offsetWidth);
    });
    const all = views.map((v) => widths.current.get(v.id) ?? 120);
    const total = all.reduce((s, w) => s + w + GAP, 0);
    const plus = canEdit ? 36 : 0;
    if (total + plus <= box.clientWidth) return setFit(views.length);
    const avail = box.clientWidth - RESERVE;
    let used = 0;
    let n = 0;
    for (const w of all) {
      if (used + w + GAP > avail) break;
      used += w + GAP;
      n++;
    }
    setFit(Math.max(1, n));
  };

  useLayoutEffect(measure, [views, renaming, canEdit]);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(box);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [views, canEdit]);

  // Sichtbare Reiter; die aktive Ansicht ist immer dabei (ersetzt notfalls die letzte)
  const shown = useMemo(() => {
    const head = views.slice(0, fit);
    if (fit >= views.length || head.some((v) => v.id === current.id)) return head;
    return [...head.slice(0, -1), current];
  }, [views, fit, current]);
  const hidden = views.length - shown.length;

  return (
    <div ref={boxRef} className={cn('flex min-w-0 flex-1 items-center py-1.5', className)}>
      <div role="tablist" aria-label={t('views.label')} className="flex min-w-0 items-center gap-1">
        {shown.map((v) =>
          renaming === v.id ? (
            <input
              key={v.id}
              autoFocus
              defaultValue={v.name}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== v.name) actions.updateView.mutate({ id: v.id, name });
                setRenaming(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                if (e.key === 'Escape') setRenaming(null);
              }}
              className="h-7 w-[120px] rounded-md border border-accent bg-bg px-1.5 text-[14px] outline-none"
              aria-label={t('views.rename')}
            />
          ) : (
            <Tab
              key={v.id}
              view={v}
              active={v.id === current.id}
              canEdit={canEdit}
              canDelete={views.length > 1}
              onSelect={() => onSelect(v.id)}
              onRename={() => setRenaming(v.id)}
              actions={actions}
              onSelectId={onSelect}
            />
          ),
        )}
      </div>
      {hidden > 0 && (
        <AllViews
          db={db}
          current={current}
          count={hidden}
          canEdit={canEdit}
          onSelect={onSelect}
          onRename={setRenaming}
          actions={actions}
        />
      )}
      {canEdit && <AddView actions={actions} onSelect={onSelect} />}
    </div>
  );
}

function Tab({
  view: v,
  active,
  canEdit,
  canDelete,
  onSelect,
  onRename,
  onSelectId,
  actions,
}: {
  view: ViewDto;
  active: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onRename: () => void;
  onSelectId: (id: string) => void;
  actions: Actions;
}) {
  const t = useTranslations('database');
  return (
    <div
      data-view-id={v.id}
      // Der aktive Tab darf schrumpfen (Name gekürzt), sonst ragt er auf schmalen Bildschirmen
      // über die Werkzeugleiste
      className={cn(
        'group/tab flex h-7 items-center rounded-full border',
        active
          ? 'min-w-0 border-border bg-bg-elevated shadow-[0_1px_2px_rgba(15,15,15,0.06)]'
          : 'shrink-0 border-transparent',
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={active}
        onClick={onSelect}
        onDoubleClick={() => canEdit && onRename()}
        className={cn(
          'flex h-[26px] min-w-0 max-w-[220px] items-center gap-1.5 rounded-full px-2.5 text-[14px]',
          active ? 'font-medium text-fg' : 'text-fg-muted hover:bg-hover',
        )}
        title={v.name}
        data-testid="view-tab"
      >
        <ViewIcon type={v.type} className="shrink-0" />
        <span className="truncate">{v.name}</span>
      </button>
      {canEdit && active && (
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label={t('views.menu')}
              className="jt-hit -ml-1 mr-1 shrink-0 rounded-full p-0.5 text-fg-subtle hover:bg-active"
              data-testid="view-menu"
            >
              <MoreHorizontal className="size-3.5" />
            </button>
          </MenuTrigger>
          <ViewMenuContent
            view={v}
            canDelete={canDelete}
            onRename={onRename}
            onSelect={onSelectId}
            actions={actions}
          />
        </Menu>
      )}
    </div>
  );
}

function ViewMenuContent({
  view: v,
  canDelete,
  onRename,
  onSelect,
  actions,
}: {
  view: ViewDto;
  canDelete: boolean;
  onRename: () => void;
  onSelect: (id: string) => void;
  actions: Actions;
}) {
  const t = useTranslations('database');
  return (
    <MenuContent>
      <MenuItem icon={Pencil} onSelect={onRename}>
        {t('views.rename')}
      </MenuItem>
      <MenuItem
        icon={Copy}
        onSelect={() =>
          actions.createView.mutate(
            { name: `${v.name} (2)`, duplicateOf: v.id, afterId: v.id },
            { onSuccess: (nv) => onSelect(nv.id) },
          )
        }
      >
        {t('views.duplicate')}
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        icon={Trash2}
        destructive
        disabled={!canDelete}
        onSelect={() => actions.deleteView.mutate(v.id)}
      >
        {t('views.delete')}
      </MenuItem>
    </MenuContent>
  );
}

function AddView({ actions, onSelect }: { actions: Actions; onSelect: (id: string) => void }) {
  const t = useTranslations('database');
  const tv = useTranslations('views');
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label={t('views.add')}
          title={t('views.add')}
          className="ml-1 flex size-7 shrink-0 items-center justify-center rounded-full text-fg-subtle hover:bg-hover"
          data-testid="add-view"
        >
          <Plus className="size-4" />
        </button>
      </MenuTrigger>
      <MenuContent>
        {CREATABLE_VIEW_TYPES.map((type) => (
          <MenuItem
            key={type}
            icon={VIEW_ICONS[type]}
            onSelect={() =>
              actions.createView.mutate(
                { name: tv(`layouts.${type}`), type },
                { onSuccess: (v) => onSelect(v.id) },
              )
            }
            data-testid="add-view-type"
            data-layout={type}
          >
            {tv(`layouts.${type}`)}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

/** "N weitere…": alle Ansichten mit Suche, Umsortieren per Ziehen und Aktionen je Ansicht */
function AllViews({
  db,
  current,
  count,
  canEdit,
  onSelect,
  onRename,
  actions,
}: {
  db: DatabaseDto;
  current: ViewDto;
  count: number;
  canEdit: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string) => void;
  actions: Actions;
}) {
  const t = useTranslations('database');
  const tv = useTranslations('views');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const list = db.views.filter((v) => v.name.toLowerCase().includes(q.trim().toLowerCase()));

  const drop = (target: ViewDto, after: boolean) => {
    if (!drag || drag === target.id) return;
    actions.updateView.mutate(
      after ? { id: drag, afterId: target.id } : { id: drag, beforeId: target.id },
    );
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setQ('');
          setAdding(false);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="ml-1 flex h-7 shrink-0 items-center rounded-full px-2.5 text-[14px] text-fg-muted hover:bg-hover"
          data-testid="more-views"
        >
          {t('views.more', { count })}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[290px] p-1" data-testid="all-views">
        <div className="flex h-8 items-center gap-1.5 px-2 text-[14px]">
          <Search className="size-4 text-fg-subtle" />
          <input
            autoFocus={autoFocusSearch()}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('views.search')}
            aria-label={t('views.search')}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle"
            data-testid="views-search"
          />
        </div>
        <div className="my-1 h-px bg-border" />
        <div className="max-h-[320px] overflow-y-auto">
          {list.map((v) => (
            <div
              key={v.id}
              draggable={canEdit && !q}
              onDragStart={(e) => {
                setDrag(v.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', v.id);
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                setOver({ id: v.id, after: e.clientY > r.top + r.height / 2 });
              }}
              onDragLeave={() => setOver((o) => (o?.id === v.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                drop(v, over?.id === v.id ? over.after : true);
                setDrag(null);
                setOver(null);
              }}
              onDragEnd={() => {
                setDrag(null);
                setOver(null);
              }}
              className={cn(
                'group/vrow relative flex h-8 items-center gap-1 rounded-md pr-1 hover:bg-hover',
                v.id === current.id && 'bg-hover',
                drag === v.id && 'opacity-50',
                over?.id === v.id &&
                  (over.after
                    ? 'after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:bg-accent'
                    : 'before:absolute before:inset-x-1 before:-top-px before:h-0.5 before:bg-accent'),
              )}
              data-testid="all-views-row"
              data-view={v.name}
            >
              {canEdit && (
                <GripVertical
                  aria-hidden
                  className="size-3.5 shrink-0 cursor-grab text-fg-subtle opacity-0 group-hover/vrow:opacity-100 touch:opacity-100"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  onSelect(v.id);
                  setOpen(false);
                }}
                className={cn(
                  'flex h-8 min-w-0 flex-1 items-center gap-2 text-left text-[14px]',
                  !canEdit && 'pl-2',
                )}
              >
                <ViewIcon type={v.type} className="text-fg-muted" />
                <span className="truncate">{v.name}</span>
              </button>
              {canEdit && (
                <Menu>
                  <MenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={t('views.menu')}
                      className="rounded-[4px] p-0.5 text-fg-subtle opacity-0 hover:bg-active focus-visible:opacity-100 group-hover/vrow:opacity-100 data-[state=open]:opacity-100 touch:opacity-100"
                    >
                      <MoreHorizontal className="size-4" />
                    </button>
                  </MenuTrigger>
                  <ViewMenuContent
                    view={v}
                    canDelete={db.views.length > 1}
                    onRename={() => {
                      setOpen(false);
                      onSelect(v.id);
                      onRename(v.id);
                    }}
                    onSelect={(id) => {
                      setOpen(false);
                      onSelect(id);
                    }}
                    actions={actions}
                  />
                </Menu>
              )}
            </div>
          ))}
          {list.length === 0 && (
            <p className="px-2 py-1.5 text-[13px] text-fg-subtle">{t('views.noMatch')}</p>
          )}
        </div>
        {canEdit && (
          <>
            <div className="my-1 h-px bg-border" />
            {adding ? (
              <div className="grid grid-cols-2 gap-0.5">
                {CREATABLE_VIEW_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() =>
                      actions.createView.mutate(
                        { name: tv(`layouts.${type}`), type },
                        {
                          onSuccess: (v) => {
                            setOpen(false);
                            onSelect(v.id);
                          },
                        },
                      )
                    }
                    className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover"
                  >
                    <ViewIcon type={type} className="text-fg-muted" />
                    {tv(`layouts.${type}`)}
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] text-fg-muted hover:bg-hover"
                data-testid="all-views-add"
              >
                <Plus className="size-4" />
                {t('views.new')}
              </button>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
