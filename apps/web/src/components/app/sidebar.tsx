'use client';

import { cn } from '@jotion/ui';
import { Home, LayoutTemplate, PanelLeft, Search, SquarePen } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ComponentType } from 'react';
import { pageHref } from '@/lib/format';
import { setMobileNav, useMobileNav } from '@/lib/mobile-nav-store';
import { openQuickSearch } from '@/lib/quick-search-store';
import { useFavorites, usePageActions, useRealtime, useRecent, useSidebar } from '@/lib/hooks';
import { toggleSidebar, useSidebarCollapsed } from '@/lib/sidebar-store';
import { PageIcon } from '../page/page-icon';
import { PendingIcon } from '../ui/pending';
import { Tooltip } from '../ui/tooltip';
import { InboxButton } from './inbox';
import { PageTreeDnd, SectionHeader, SharedSection, TreeSection } from './page-tree';
import { QuickSearch } from './quick-search';
import { ShortcutsDialog } from './shortcuts-dialog';
import { TemplateGallery } from './template-gallery';
import { FeedbackDialog } from './feedback-dialog';
import { ImportDialog } from './import-dialog';
import { TrashDialog } from './trash-dialog';
import { AccountMenu } from './account-menu';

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

/** "Kürzlich verwendet": zuletzt geöffnete Seiten, einklappbar */
function RecentSection({ ws }: { ws: string }) {
  const t = useTranslations('sidebar');
  const tc = useTranslations('common');
  const pathname = usePathname();
  const recent = useRecent(ws);
  const [folded, setFolded] = useState(false);
  const items = (recent.data ?? []).slice(0, 8);
  if (!items.length) return null;
  return (
    <div className="mt-3" data-testid="section-recent">
      <SectionHeader title={t('recent')} folded={folded} onFold={() => setFolded((f) => !f)} />
      {!folded &&
        items.map((r) => {
          const active = pathname === pageHref(ws, r.id);
          return (
            <Link
              key={r.id}
              href={pageHref(ws, r.id)}
              className={cn(
                'jt-side-item',
                active ? 'bg-active font-medium text-fg' : 'hover:bg-hover',
              )}
            >
              <PageIcon icon={r.icon} />
              <span className="truncate">{r.title || tc('untitled')}</span>
            </Link>
          );
        })}
    </div>
  );
}

export function Sidebar({ ws }: { ws: string }) {
  const t = useTranslations('sidebar');
  const tc = useTranslations('common');
  const pathname = usePathname();
  const sidebar = useSidebar(ws);
  const favorites = useFavorites(ws);
  const { create } = usePageActions(ws);
  const [trashOpen, setTrashOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [favFolded, setFavFolded] = useState(false);
  const collapsed = useSidebarCollapsed();
  useRealtime(ws);
  // Phase 12: auf schmalen Bildschirmen ausklappbar, schließt beim Seitenwechsel
  const mobileOpen = useMobileNav();
  useEffect(() => setMobileNav(false), [pathname]);
  // Strg/Cmd + \ blendet die Seitenleiste ein und aus (wie in Notion)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
          {(favorites.data?.length ?? 0) > 0 && (
            <div className="mt-3">
              <SectionHeader
                title={t('favorites')}
                folded={favFolded}
                onFold={() => setFavFolded((f) => !f)}
              />
              {!favFolded &&
                favorites.data!.map((f) => {
                  const active = pathname === pageHref(ws, f.id);
                  return (
                    <Link
                      key={f.id}
                      href={pageHref(ws, f.id)}
                      className={cn(
                        'jt-side-item',
                        active ? 'bg-active font-medium text-fg' : 'hover:bg-hover',
                      )}
                    >
                      <PageIcon icon={f.icon} />
                      <span className="truncate">{f.title || tc('untitled')}</span>
                    </Link>
                  );
                })}
            </div>
          )}

          <RecentSection ws={ws} />

          <PageTreeDnd ws={ws}>
            <TreeSection
              scope="TEAM"
              title={t('team')}
              nodes={sidebar.data?.team ?? []}
              onAdd={() => create.mutate({ scope: 'TEAM' })}
            />
            <TreeSection
              scope="PRIVATE"
              title={t('private')}
              nodes={sidebar.data?.private ?? []}
              onAdd={() => create.mutate({ scope: 'PRIVATE' })}
            />
            <SharedSection title={t('shared')} nodes={sidebar.data?.shared ?? []} />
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
              Strg K
            </kbd>
          </button>
          <Tooltip label={t('newPage')} side="top">
            <button
              type="button"
              onClick={() => !create.isPending && create.mutate({ scope: 'PRIVATE' })}
              aria-busy={create.isPending || undefined}
              className="jt-pill jt-pill-raised size-11"
              aria-label={t('newPage')}
              data-testid="nav-new-page"
            >
              <PendingIcon busy={create.isPending} icon={SquarePen} className="size-[19px]" />
            </button>
          </Tooltip>
        </div>
        <TrashDialog ws={ws} open={trashOpen} onOpenChange={setTrashOpen} />
        <ImportDialog ws={ws} open={importOpen} onOpenChange={setImportOpen} />
        <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
        <TemplateGallery ws={ws} open={gallery} onOpenChange={setGallery} />
        <QuickSearch ws={ws} />
        <ShortcutsDialog />
      </aside>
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
