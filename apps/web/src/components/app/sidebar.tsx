'use client';

import type { PageIcon as PageIconValue } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Home, LayoutTemplate, PanelLeft, Search, SquarePen } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ComponentType } from 'react';
import { pageHref } from '@/lib/format';
import { setMobileNav, useMobileNav } from '@/lib/mobile-nav-store';
import { openQuickSearch } from '@/lib/quick-search-store';
import { useFavorites, usePageActions, useRealtime, useRecent, useSidebar } from '@/lib/hooks';
import { applySection, useSectionOrder, useSectionPref, type SectionId } from '@/lib/section-prefs';
import { useKbd } from '@/lib/keys';
import { toggleSidebar, useSidebarCollapsed } from '@/lib/sidebar-store';
import { useLongPress } from '@/lib/touch';
import { PageIcon } from '../page/page-icon';
import { Tooltip } from '../ui/tooltip';
import { InboxButton } from './inbox';
import { PageItemMenu } from './page-item-menu';
import { PageTreeDnd, RenameInput, SectionHeader, SharedSection, TreeSection } from './page-tree';
import { QuickSearch } from './quick-search';
import { ShortcutsDialog } from './shortcuts-dialog';
import { useGlobalShortcuts } from '@/lib/shortcuts';
import { NewPageDialog } from './new-page-dialog';
import { openNewPage } from '@/lib/new-page-store';
import { TemplateGallery } from './template-gallery';
import { QuickCapture } from '../tools/quick-capture';
import { FeedbackDialog } from './feedback-dialog';
import { ImportDialog } from './import-dialog';
import { TrashDialog } from './trash-dialog';
import { AccountMenu } from './account-menu';
import { SectionMenu, SectionMore } from './section-menu';
import { FocusPill } from '../tools/focus-pill';
import { toolHref, usePinnedTools } from '@/lib/tools';
import { useToolStats } from '@/lib/tool-stats';
import { useExpanded } from '@/lib/use-expanded';
import { AppIcon } from '../tools/app-icon';

/** Runder Knopf oben in der Seitenleiste (Startseite, Vorlagen), wie in Notion */
function Pill({
  icon: Icon,
  label,
  href,
  active,
  onClick,
  testId,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  href?: string;
  active?: boolean;
  onClick?: () => void;
  testId?: string;
}) {
  const inner = (
    <>
      <Icon className="size-[19px]" />
      <span className="sr-only">{label}</span>
    </>
  );
  const className = cn('jt-pill', active && 'jt-pill-active');
  return (
    <Tooltip label={label}>
      {href ? (
        <Link
          href={href}
          className={className}
          aria-current={active ? 'page' : undefined}
          data-testid={testId}
        >
          {inner}
        </Link>
      ) : (
        <button type="button" className={className} onClick={onClick} data-testid={testId}>
          {inner}
        </button>
      )}
    </Tooltip>
  );
}

/** Einfacher Abschnitt mit Seitenlinks (Favoriten, Kürzlich verwendet), einklappbar */
/**
 * Eintrag in „Favoriten“ und „Kürzlich verwendet“. Wie im Seitenbaum öffnet langes Drücken
 * (Touch) dasselbe Menü wie die drei Punkte.
 */
function LinkSectionItem({
  ws,
  item,
  active,
  untitled,
}: {
  ws: string;
  item: { id: string; title: string; icon: PageIconValue | null };
  active: boolean;
  untitled: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const { update } = usePageActions(ws);
  const longPress = useLongPress(() => setMenuOpen(true));
  return (
    <div
      {...longPress}
      className={cn(
        'jt-side-item group relative pr-1 touch:select-none touch:[-webkit-touch-callout:none]',
        active ? 'bg-active font-medium text-fg' : 'hover:bg-hover',
      )}
      data-testid="section-item"
    >
      {renaming ? (
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <PageIcon icon={item.icon} />
          <RenameInput
            initial={item.title}
            onDone={(title) => {
              setRenaming(false);
              if (title !== null && title.trim() !== item.title)
                update.mutate({ id: item.id, title: title.trim() });
            }}
          />
        </div>
      ) : (
        <Link
          href={pageHref(ws, item.id)}
          className="flex min-w-0 flex-1 items-center gap-2 self-stretch outline-none"
        >
          <PageIcon icon={item.icon} />
          <span className="truncate">{item.title || untitled}</span>
        </Link>
      )}
      {/* Dasselbe Drei-Punkte-Menü wie im Seitenbaum, 1.3.11 auch mit Umbenennen */}
      <div className="flex items-center opacity-0 group-hover:opacity-100 has-[[data-state=open]]:opacity-100 touch:opacity-100">
        <PageItemMenu
          ws={ws}
          node={item}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onRename={() => setTimeout(() => setRenaming(true), 0)}
        />
      </div>
    </div>
  );
}

function LinkSection({
  id,
  ws,
  title,
  items,
  sortable,
}: {
  id: SectionId;
  ws: string;
  title: string;
  items: { id: string; title: string; icon: PageIconValue | null; lastEditedAt?: string }[];
  sortable: boolean;
}) {
  const tc = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const pref = useSectionPref(id);
  const [folded, setFolded] = useState(false);
  if (!items.length) return null;
  const { visible, hidden } = applySection(items, pref, locale);
  return (
    <div className="mt-3" data-testid={`section-${id}`}>
      <SectionHeader title={title} folded={folded} onFold={() => setFolded((f) => !f)}>
        <SectionMenu id={id} title={title} sortable={sortable} className="ml-auto" />
      </SectionHeader>
      {!folded &&
        visible.map((r) => (
          <LinkSectionItem
            key={r.id}
            ws={ws}
            item={r}
            active={pathname === pageHref(ws, r.id)}
            untitled={tc('untitled')}
          />
        ))}
      {!folded && (
        <SectionMore
          id={id}
          ws={ws}
          title={title}
          items={items}
          hidden={hidden}
          sortable={sortable}
        />
      )}
    </div>
  );
}

/** Apps in der Seitenleiste mit der Zahl offener Dinge; die Auswahl trifft man auf der Seite „Apps“ */
function PinnedTools({ ws }: { ws: string }) {
  const t = useTranslations('tools');
  const pathname = usePathname();
  const pinned = usePinnedTools();
  const stats = useToolStats(ws);
  const { expanded, toggle } = useExpanded(`${ws}:apps`);
  const folded = expanded.has('folded');
  const item = (href: string, active: boolean) => ({
    href,
    className: cn('jt-side-item', active ? 'bg-active font-medium text-fg' : 'hover:bg-hover'),
    'aria-current': active ? ('page' as const) : undefined,
  });
  return (
    <div className="mt-1" data-testid="pinned-tools">
      <SectionHeader title={t('title')} folded={folded} onFold={() => toggle('folded')} />
      {!folded &&
        pinned.map((id) => {
          const href = toolHref(ws, id);
          const badge = stats[id]?.badge;
          return (
            <Link
              key={id}
              {...item(href, pathname === href || pathname.startsWith(`${href}/`))}
              data-testid={`pinned-tool-${id}`}
            >
              <AppIcon id={id} />
              <span className="truncate">{t(`items.${id}.name`)}</span>
              {badge != null && (
                <span className="ml-auto pr-1 text-[12px] tabular-nums text-fg-subtle">
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      {!folded && (
        <Link {...item(toolHref(ws), pathname === toolHref(ws))} data-testid="nav-apps">
          <AppIcon id="" />
          <span className="truncate text-fg-muted">{t('all')}</span>
        </Link>
      )}
    </div>
  );
}

export function Sidebar({ ws }: { ws: string }) {
  const t = useTranslations('sidebar');
  const pathname = usePathname();
  const sidebar = useSidebar(ws);
  const favorites = useFavorites(ws);
  const [trashOpen, setTrashOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [gallery, setGallery] = useState(false);
  const recent = useRecent(ws);
  const order = useSectionOrder();
  const collapsed = useSidebarCollapsed();
  const kbd = useKbd();
  useRealtime(ws);
  // Phase 12: auf schmalen Bildschirmen ausklappbar, schließt beim Seitenwechsel
  const mobileOpen = useMobileNav();
  useEffect(() => setMobileNav(false), [pathname]);
  // Alle Tastenkürzel der App (u. a. Strg/Cmd + \\ für die Seitenleiste)
  useGlobalShortcuts(ws);

  return (
    <>
      {mobileOpen && (
        <div
          className="jt-overlay fixed inset-0 z-30 md:hidden"
          onClick={() => setMobileNav(false)}
          aria-hidden
          data-testid="mobile-backdrop"
        />
      )}
      <aside
        aria-label="Sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex h-full w-[min(85vw,300px)] shrink-0 flex-col pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)] md:p-0 border-r border-border bg-bg-sidebar transition-transform md:static md:z-auto md:w-[264px] md:translate-x-0 print:hidden',
          mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full',
          collapsed && 'md:hidden',
        )}
        data-testid="sidebar"
        data-open={mobileOpen ? 'true' : 'false'}
      >
        <div className="flex items-center gap-2 px-3 pb-2 pt-3">
          <AccountMenu
            ws={ws}
            onTrash={() => setTrashOpen(true)}
            onImport={() => setImportOpen(true)}
            onFeedback={() => setFeedbackOpen(true)}
          />
          <Pill
            icon={Home}
            label={t('home')}
            href={`/w/${ws}`}
            active={pathname === `/w/${ws}`}
            testId="nav-home"
          />
          <InboxButton ws={ws} />
          <Pill
            icon={LayoutTemplate}
            label={t('templates')}
            onClick={() => setGallery(true)}
            testId="nav-templates"
          />
        </div>
        <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
          <PinnedTools ws={ws} />
          <PageTreeDnd ws={ws}>
            {order.map((id) => {
              switch (id) {
                case 'favorites':
                  return (
                    <LinkSection
                      key={id}
                      id={id}
                      ws={ws}
                      title={t('favorites')}
                      items={favorites.data ?? []}
                      sortable
                    />
                  );
                case 'recent':
                  return (
                    <LinkSection
                      key={id}
                      id={id}
                      ws={ws}
                      title={t('recent')}
                      items={recent.data ?? []}
                      sortable={false}
                    />
                  );
                case 'TEAM':
                case 'PRIVATE':
                  return (
                    <TreeSection
                      key={id}
                      scope={id}
                      title={t(id === 'TEAM' ? 'team' : 'private')}
                      nodes={(id === 'TEAM' ? sidebar.data?.team : sidebar.data?.private) ?? []}
                      onAdd={() => openNewPage({ scope: id })}
                    />
                  );
                case 'SHARED':
                  return (
                    <SharedSection
                      key={id}
                      title={t('shared')}
                      nodes={sidebar.data?.shared ?? []}
                    />
                  );
              }
            })}
          </PageTreeDnd>
        </nav>
        <div className="flex items-center gap-2 px-3 pb-3 pt-2">
          <button
            type="button"
            onClick={openQuickSearch}
            className="jt-pill jt-pill-raised h-11 flex-1 justify-start gap-2.5 px-4 text-[15px] text-fg-muted"
            data-testid="nav-search"
          >
            <Search className="size-[18px] shrink-0" />
            <span className="truncate">{t('search')}</span>
            <kbd className="ml-auto hidden font-sans text-[11px] text-fg-subtle md:inline">
              {kbd('Mod+K')}
            </kbd>
          </button>
          <Tooltip label={t('newPage')} side="top">
            <button
              type="button"
              onClick={() => openNewPage()}
              className="jt-pill jt-pill-raised size-11"
              aria-label={t('newPage')}
              data-testid="nav-new-page"
            >
              <SquarePen className="size-[19px]" />
            </button>
          </Tooltip>
        </div>
        <TrashDialog ws={ws} open={trashOpen} onOpenChange={setTrashOpen} />
        <ImportDialog ws={ws} open={importOpen} onOpenChange={setImportOpen} />
        <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
        <TemplateGallery ws={ws} open={gallery} onOpenChange={setGallery} />
        <NewPageDialog ws={ws} />
        <QuickCapture ws={ws} />
        <QuickSearch
          ws={ws}
          onTrash={() => setTrashOpen(true)}
          onImport={() => setImportOpen(true)}
          onTemplates={() => setGallery(true)}
        />
        <ShortcutsDialog />
      </aside>
      <FocusPill ws={ws} />
    </>
  );
}

/**
 * Eingeklappte Seitenleiste wieder öffnen, wo es keine Seiten-Kopfzeile mit dem Knopf gibt
 * (Startseite, Einstellungen).
 */
export function SidebarReopen() {
  const t = useTranslations('sidebar');
  const collapsed = useSidebarCollapsed();
  const pathname = usePathname();
  if (!collapsed || /\/p\//.test(pathname)) return null;
  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={t('toggleSidebar')}
      className="jt-pill jt-pill-raised fixed left-3 top-3 z-20 hidden size-9 md:inline-flex"
      data-testid="sidebar-reopen"
    >
      <PanelLeft className="size-[18px]" />
    </button>
  );
}
