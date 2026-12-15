'use client';

import {
  operatorsFor,
  type DatabaseDto,
  type FilterGroup,
  type ViewDto,
  type ViewType,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  ArrowUpDown,
  Database as DatabaseIcon,
  Eye,
  ListFilter,
  Lock,
  MoreHorizontal,
  Search,
  Table2,
  WrapText,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type MouseEvent } from 'react';
import { pageHref } from '@/lib/format';
import { isTouchDevice, TEXT_ENTRY } from '@/lib/touch';
import { usePageActions } from '@/lib/hooks';
import { PageIcon } from '../page/page-icon';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { countConditions, FilterEditor, SortEditor } from './filter-editor';
import { RowPeek } from './row-peek';
import { NewRowButton } from './row-templates-menu';
import { AutomationsButton } from './automations';
import { orderedProperties, TableView } from './table-view';
import { BoardView } from './views/board-view';
import { CalendarView } from './views/calendar-view';
import { ChartView } from './views/chart-view';
import { GroupedTable } from './views/grouped-table';
import { ListGalleryView } from './views/list-gallery';
import { TimelineView } from './views/timeline-view';
import { FilterChips } from './views/filter-chips';
import { ViewSettings } from './views/view-settings';
import { ViewTabs } from './view-tabs';
import {
  useCalculations,
  useDatabase,
  useDatabaseActions,
  useFlatRows,
  useMembers,
  useRows,
} from './use-database';

const viewKey = (id: string) => `jotion:db-view:${id}`;

/**
 * Datenbank mit Ansichten-Tabs, Werkzeugleiste (Filter, Sortierung, Suche, Spalten) und
 * Table View. mode "page" für Full-Page-Datenbanken, "inline" für den Block im Editor.
 */
export function DatabaseView({
  databaseId,
  mode,
  editable = true,
}: {
  databaseId: string;
  mode: 'page' | 'inline';
  editable?: boolean;
}) {
  const t = useTranslations('database');
  const q = useDatabase(databaseId);
  if (q.isError)
    return (
      <div
        className="flex items-center gap-2 py-2 text-[14px] text-fg-subtle"
        data-testid="database-no-access"
      >
        <Lock className="size-4" />
        {t('noAccess')}
      </div>
    );
  if (!q.data) return <div className="h-24" aria-busy="true" />;
  return (
    <DatabaseBody
      db={q.data}
      mode={mode}
      editable={editable && q.data.canEdit}
      interactive={editable && q.data.canInteract}
    />
  );
}

function DatabaseBody({
  db,
  mode,
  editable,
  interactive,
}: {
  db: DatabaseDto;
  mode: 'page' | 'inline';
  editable: boolean;
  /** 1.3.9: Häkchen, Status, Auswahl und Knöpfe (Stufe "interagieren") */
  interactive: boolean;
}) {
  const t = useTranslations('database');
  const [viewId, setViewId] = useState<string | null>(null);
  useEffect(() => {
    try {
      setViewId(localStorage.getItem(viewKey(db.id)));
    } catch {
      /* ohne Speicher */
    }
  }, [db.id]);
  const view: ViewDto | undefined = db.views.find((v) => v.id === viewId) ?? db.views[0];
  const selectView = (id: string) => {
    setViewId(id);
    try {
      localStorage.setItem(viewKey(db.id), id);
    } catch {
      /* ohne Speicher */
    }
  };

  const tv = useTranslations('views');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(h);
  }, [search]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  // Filterleiste pro Ansicht einklappbar (Filter bleiben aktiv), wie in Notion
  const [chipsHidden, setChipsHidden] = useState<Record<string, boolean>>({});
  const [peek, setPeek] = useState<string | null>(null);
  const router = useRouter();

  const members = useMembers(db.workspaceId);
  const actions = useDatabaseActions(db);
  const rowsQ = useRows(db, view, debounced, {
    enabled: !view || (view.type === 'table' && !view.config.groupBy),
  });
  const { rows, total } = useFlatRows(rowsQ.data);
  const calc = useCalculations(db, view, debounced);
  const canEditStructure = editable;
  const canEditSchema = editable && !db.sourceMissing;
  const pageActions = usePageActions(db.workspaceId);

  if (!view) return null;
  const cfg = view.config;

  /** Unterelemente wie in Notion: eine einseitige Selbst-Relation "Übergeordnet" mit Gegenseite */
  async function toggleSubItems(on: boolean) {
    if (!on) return saveConfig({ subItems: null });
    const existing = db.properties.find((p) => {
      const c = p.config as { targetDatabaseId?: string; limit?: string; twoWay?: boolean };
      return (
        p.type === 'relation' && c.targetDatabaseId === db.dataId && c.limit === 'one' && c.twoWay
      );
    });
    const prop =
      existing ??
      (await actions.createProperty.mutateAsync({
        name: t('subItems.parent'),
        type: 'relation',
        config: {
          targetDatabaseId: db.dataId,
          twoWay: true,
          limit: 'one',
          reverseName: t('subItems.children'),
        },
      }));
    saveConfig({ subItems: { propertyId: prop.id } });
  }
  const props = orderedProperties(db, cfg);
  const saveConfig = (patch: Partial<typeof cfg>) =>
    actions.updateView.mutate({ id: view.id, config: patch });
  const filterBy = (propertyId: string) => {
    const prop = db.properties.find((p) => p.id === propertyId);
    if (!prop || !operatorsFor(prop.type).length) return;
    const root: FilterGroup = cfg.filter ?? { type: 'group', op: 'and', children: [] };
    saveConfig({
      filter: {
        ...root,
        children: [
          ...root.children,
          {
            type: 'condition',
            propertyId,
            operator: operatorsFor(prop.type)[0]!,
            value: prop.type === 'checkbox' ? true : undefined,
          },
        ],
      },
    });
    setChipsHidden((h) => ({ ...h, [view.id]: false }));
    setFilterOpen(true);
  };
  const filterCount = countConditions(cfg.filter);
  const chipsShown = (filterCount > 0 || cfg.sorts.length > 0) && !chipsHidden[view.id];
  // Mit aktiven Filtern klappt das Filter-Icon nur die Filterleiste ein und aus
  const onFilterOpen = (open: boolean) => {
    if (open && filterCount > 0) {
      setChipsHidden((h) => ({ ...h, [view.id]: !h[view.id] }));
      return;
    }
    setFilterOpen(open);
  };
  // Ansichtsoption "Seiten öffnen in": Vorschau rechts, Fenster in der Mitte oder ganze Seite
  const openRow = (rowId: string) =>
    cfg.openPagesIn === 'full' ? router.push(pageHref(db.workspaceId, rowId)) : setPeek(rowId);
  const viewProps = {
    db,
    view,
    search: debounced,
    members: members.data ?? [],
    actions,
    editable,
    onOpenRow: openRow,
    saveConfig: (patch: Partial<typeof cfg>) => saveConfig(patch),
  };
  const setLock = (locked: boolean) =>
    pageActions.update.mutate(
      { id: db.id, settings: { locked } },
      { onSuccess: () => void actions.refreshDb() },
    );

  return (
    <div
      className={cn('flex min-w-0 flex-col', mode === 'inline' && 'my-2')}
      onPointerDownCapture={(e) => (lastPointer = e.pointerType)}
      onMouseDown={keepKeyboardClosed}
      data-testid="database-view"
      data-hide-icons={cfg.showPageIcon === false || undefined}
    >
      {mode === 'inline' && (
        <InlineHeader
          db={db}
          editable={editable}
          onRename={(title) => pageActions.update.mutate({ id: db.id, title })}
        />
      )}
      {db.sourceMissing ? (
        <div
          className="flex items-center gap-2 rounded-md bg-hover px-3 py-3 text-[14px] text-fg-muted"
          data-testid="database-source-missing"
        >
          <Lock className="size-4" />
          {t('sourceMissing')}
        </div>
      ) : (
        <>
          {/* 1.3.9: Ist es schmal (Handy), stehen die Reiter in einer eigenen Zeile über den
              Knöpfen, statt vom Rest zusammengedrückt zu werden */}
          <div className="@container">
            <div className="flex min-h-[40px] flex-wrap items-center gap-x-1 border-b border-border">
              <ViewTabs
                db={db}
                current={view}
                editable={canEditStructure}
                onSelect={selectView}
                actions={actions}
                className="@max-[34rem]:basis-full"
              />
              <div className="ml-auto flex shrink-0 items-center justify-end gap-0.5 text-fg-muted @max-[34rem]:w-full @max-[34rem]:min-w-0 @max-[34rem]:pb-1.5">
                <Popover open={filterOpen} onOpenChange={onFilterOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={cn(
                        'jt-hit flex h-7 min-w-7 items-center justify-center gap-1 rounded-full px-1.5 text-[14px] hover:bg-hover',
                        filterCount > 0 && 'text-accent',
                      )}
                      aria-label={t('toolbar.filter')}
                      title={t('toolbar.filter')}
                      data-testid="filter-button"
                      data-chips={filterCount > 0 ? (chipsShown ? 'shown' : 'hidden') : undefined}
                    >
                      <ListFilter className="size-4" />
                      {filterCount > 0 && <span className="text-[12px]">{filterCount}</span>}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="p-0">
                    <FilterEditor
                      props={props}
                      members={members.data ?? []}
                      filter={cfg.filter}
                      onChange={(filter) => saveConfig({ filter })}
                    />
                  </PopoverContent>
                </Popover>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={cn(
                        'jt-hit flex h-7 min-w-7 items-center justify-center gap-1 rounded-full px-1.5 text-[14px] hover:bg-hover',
                        cfg.sorts.length > 0 && 'text-accent',
                      )}
                      aria-label={t('toolbar.sort')}
                      title={t('toolbar.sort')}
                      data-testid="sort-button"
                    >
                      <ArrowUpDown className="size-4" />
                      {cfg.sorts.length > 0 && (
                        <span className="text-[12px]">{cfg.sorts.length}</span>
                      )}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="p-0">
                    <SortEditor
                      props={props}
                      sorts={cfg.sorts}
                      onChange={(sorts) => saveConfig({ sorts })}
                    />
                  </PopoverContent>
                </Popover>
                {searchOpen || search ? (
                  // 1.3.11: Auf schmalen Bildschirmen füllt das Suchfeld die Zeile, statt die
                  // übrigen Knöpfe aus dem Bild zu schieben
                  <div className="flex h-7 min-w-0 items-center gap-1 rounded-full border border-border px-2.5 @max-[34rem]:flex-1">
                    <Search className="size-3.5 shrink-0" />
                    <input
                      autoFocus
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onBlur={() => !search && setSearchOpen(false)}
                      onKeyDown={(e) => e.key === 'Escape' && (setSearch(''), setSearchOpen(false))}
                      placeholder={t('toolbar.searchPlaceholder')}
                      aria-label={t('toolbar.search')}
                      className="w-[140px] min-w-0 bg-transparent text-[14px] text-fg outline-none @max-[34rem]:w-full"
                      data-testid="database-search"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        aria-label={t('toolbar.clearSearch')}
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    aria-label={t('toolbar.search')}
                    title={t('toolbar.search')}
                    className="jt-hit flex size-7 items-center justify-center rounded-full hover:bg-hover"
                    data-testid="search-button"
                  >
                    <Search className="size-4" />
                  </button>
                )}
                {db.locked && (
                  <span
                    className="flex h-7 items-center gap-1 px-1 text-[12px] text-fg-subtle"
                    title={tv('lockedHint')}
                    data-testid="database-locked"
                  >
                    <Lock className="size-3.5" />
                    <span className="hidden sm:inline">{tv('locked')}</span>
                  </span>
                )}
                <ViewSettings
                  db={db}
                  view={view}
                  editable={canEditStructure}
                  onLayout={(type) =>
                    actions.updateView.mutate({
                      id: view.id,
                      type: type as Exclude<ViewType, 'chart'>,
                    })
                  }
                  saveConfig={saveConfig}
                  onLock={setLock}
                  onSubItems={canEditSchema ? toggleSubItems : undefined}
                />
                {view.type === 'table' && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        aria-label={t('toolbar.properties')}
                        title={t('toolbar.properties')}
                        className="jt-hit flex size-7 items-center justify-center rounded-full hover:bg-hover"
                        data-testid="properties-button"
                      >
                        <MoreHorizontal className="size-4" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-[260px] p-1">
                      <div className="px-2 pb-1 pt-1.5 text-[12px] font-medium text-fg-subtle">
                        {t('toolbar.properties')}
                      </div>
                      {props.map((p) => {
                        const vis =
                          p.type === 'title' ||
                          cfg.properties.find((x) => x.id === p.id)?.visible !== false;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={p.type === 'title'}
                            onClick={() =>
                              saveConfig({
                                properties: props.map((x) => {
                                  const cur = cfg.properties.find((c) => c.id === x.id);
                                  return {
                                    id: x.id,
                                    visible: x.id === p.id ? !vis : (cur?.visible ?? true),
                                    ...(cur?.width ? { width: cur.width } : {}),
                                  };
                                }),
                              })
                            }
                            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover disabled:opacity-60"
                            data-testid="toggle-property"
                            data-property={p.name}
                          >
                            <span className="flex-1 truncate">{p.name}</span>
                            <Eye
                              className={cn(
                                'size-4',
                                vis ? 'text-fg' : 'text-fg-subtle opacity-40',
                              )}
                            />
                          </button>
                        );
                      })}
                      <div className="my-1 h-px bg-border" />
                      <button
                        type="button"
                        onClick={() => saveConfig({ wrapCells: !cfg.wrapCells })}
                        className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover"
                      >
                        <WrapText className="size-4" />
                        <span className="flex-1">{t('toolbar.wrap')}</span>
                        {cfg.wrapCells && <span className="text-fg-subtle">✓</span>}
                      </button>
                    </PopoverContent>
                  </Popover>
                )}
                {editable && <AutomationsButton db={db} />}
                {editable && <NewRowButton db={db} actions={actions} onOpen={openRow} />}
              </div>
            </div>
          </div>
          {chipsShown && (
            <FilterChips
              props={props}
              members={members.data ?? []}
              filter={cfg.filter}
              sorts={cfg.sorts}
              editable={canEditStructure}
              onFilter={(filter) => saveConfig({ filter })}
              onSorts={(sorts) => saveConfig({ sorts })}
            />
          )}
          {view.type === 'board' ? (
            <BoardView {...viewProps} canEditSchema={canEditSchema} />
          ) : view.type === 'list' || view.type === 'gallery' || view.type === 'feed' ? (
            <ListGalleryView {...viewProps} layout={view.type} />
          ) : view.type === 'calendar' ? (
            <CalendarView {...viewProps} />
          ) : view.type === 'timeline' ? (
            <TimelineView {...viewProps} />
          ) : view.type === 'chart' ? (
            <ChartView {...viewProps} />
          ) : cfg.groupBy && db.properties.some((p) => p.id === cfg.groupBy!.propertyId) ? (
            <GroupedTable
              db={db}
              view={view}
              search={debounced}
              ctx={{
                workspaceId: db.workspaceId,
                members: members.data ?? [],
                actions,
                editable,
                interactive,
              }}
              actions={actions}
              canEditSchema={canEditSchema}
              onOpenRow={openRow}
              maxHeight="70vh"
              onFilterBy={filterBy}
            />
          ) : (
            <TableView
              db={db}
              view={view}
              rows={rows}
              total={total}
              hasNextPage={Boolean(rowsQ.hasNextPage)}
              fetchNextPage={() => void rowsQ.fetchNextPage()}
              loading={rowsQ.isFetching}
              calculations={calc.data ?? {}}
              ctx={{
                workspaceId: db.workspaceId,
                members: members.data ?? [],
                actions,
                editable,
                interactive,
              }}
              actions={actions}
              canEditSchema={canEditSchema}
              onOpenRow={openRow}
              maxHeight={mode === 'page' ? 'calc(100vh - 220px)' : '520px'}
              onFilterBy={filterBy}
            />
          )}
        </>
      )}
      {peek && (
        <RowPeek
          databaseId={db.id}
          dataId={db.dataId}
          rowId={peek}
          onClose={() => setPeek(null)}
          variant={cfg.openPagesIn === 'center' ? 'center' : 'side'}
        />
      )}
    </div>
  );
}

function InlineHeader({
  db,
  editable,
  onRename,
}: {
  db: DatabaseDto;
  editable: boolean;
  onRename: (title: string) => void;
}) {
  const t = useTranslations('database');
  const [draft, setDraft] = useState(db.title);
  useEffect(() => setDraft(db.title), [db.title]);
  const title = db.source && !db.title ? db.source.title : draft;
  return (
    <div className="flex items-center gap-2 pb-1">
      <PageIcon icon={db.icon ?? db.source?.icon ?? null} size={22} />
      {editable && !(db.source && !db.title) ? (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => draft !== db.title && onRename(draft)}
          onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
          placeholder={t('untitled')}
          aria-label={t('title')}
          className="min-w-0 flex-1 bg-transparent text-[20px] font-semibold outline-none placeholder:text-fg-subtle"
          data-testid="database-title"
        />
      ) : (
        <span className="truncate text-[20px] font-semibold">{title || t('untitled')}</span>
      )}
      {db.source && (
        <Link
          href={pageHref(db.workspaceId, db.source.id)}
          className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-fg-subtle hover:bg-hover"
          data-testid="linked-source"
        >
          <DatabaseIcon className="size-3.5" />
          {t('linkedFrom', { title: db.source.title || t('untitled') })}
        </Link>
      )}
      {!db.source && (
        <Link
          href={pageHref(db.workspaceId, db.id)}
          className="flex shrink-0 items-center rounded-md p-1 text-fg-subtle hover:bg-hover"
          aria-label={t('openFullPage')}
        >
          <Table2 className="size-4" />
        </Link>
      )}
    </div>
  );
}

/** Art des letzten Zeigers (touch, mouse, pen) in einer Datenbankansicht */
let lastPointer = '';

/**
 * Touch: Antippen von Knöpfen, Reitern oder Auswahlkästchen soll keine Tastatur öffnen. iOS gibt
 * den Fokus sonst an den umgebenden Editor (Inline-Datenbank) oder an das zuletzt fokussierte Feld.
 */
function keepKeyboardClosed(e: MouseEvent<HTMLDivElement>) {
  // 1.3.9: auch auf Tablets, die eine Maus oder ein Trackpad melden, solange der Finger tippt
  if (!isTouchDevice() && lastPointer !== 'touch') return;
  const target = e.target as HTMLElement;
  if (target.closest(TEXT_ENTRY)) return;
  e.preventDefault();
  const active = document.activeElement as HTMLElement | null;
  if (active?.closest(TEXT_ENTRY)) active.blur();
}
