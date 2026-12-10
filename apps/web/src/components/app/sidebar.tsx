'use client';

import { cn } from '@jotion/ui';
import {
  FileUp,
  Home,
  LayoutTemplate,
  MessageSquarePlus,
  Search,
  Settings,
  Star,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ComponentType } from 'react';
import { pageHref } from '@/lib/format';
import { setMobileNav, useMobileNav } from '@/lib/mobile-nav-store';
import { openQuickSearch } from '@/lib/quick-search-store';
import { useFavorites, usePageActions, useRealtime, useSidebar } from '@/lib/hooks';
import { LanguageSwitch } from '../language-switch';
import { PageIcon } from '../page/page-icon';
import { ThemeSwitch } from '../theme-switch';
import { InboxButton } from './inbox';
import { useMe } from './providers';
import { PageTreeDnd, SharedSection, TreeSection } from './page-tree';
import { QuickSearch } from './quick-search';
import { ShortcutsDialog } from './shortcuts-dialog';
import { TemplateGallery } from './template-gallery';
import { FeedbackDialog } from './feedback-dialog';
import { ImportDialog } from './import-dialog';
import { TrashDialog } from './trash-dialog';
import { WorkspaceSwitcher } from './workspace-switcher';

function NavItem({
  icon: Icon,
  label,
  href,
  active,
  onClick,
  disabledHint,
  testId,
  shortcut,
  badge,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  href?: string;
  active?: boolean;
  onClick?: () => void;
  disabledHint?: string;
  testId?: string;
  shortcut?: string;
  /** 1.2: Zähler, z. B. wartende Registrierungen für Admins */
  badge?: number;
}) {
  const className = cn(
    'flex h-[30px] w-full items-center gap-2 rounded-md px-2 text-[14px] text-fg-muted transition-colors',
    active ? 'bg-active font-medium text-fg' : 'hover:bg-hover',
    disabledHint && 'cursor-default opacity-70',
  );
  const inner = (
    <>
      <Icon className="size-[18px] shrink-0 opacity-80" />
      <span className="truncate">{label}</span>
      {shortcut && <kbd className="ml-auto font-sans text-[11px] text-fg-subtle">{shortcut}</kbd>}
      {!!badge && (
        <span
          className="ml-auto rounded-full bg-accent px-1.5 text-[11px] font-medium text-white"
          data-testid={testId ? `${testId}-badge` : undefined}
        >
          {badge}
        </span>
      )}
    </>
  );
  if (href)
    return (
      <Link
        href={href}
        className={className}
        aria-current={active ? 'page' : undefined}
        data-testid={testId}
      >
        {inner}
      </Link>
    );
  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      title={disabledHint}
      aria-disabled={disabledHint ? true : undefined}
      data-testid={testId}
    >
      {inner}
    </button>
  );
}

export function Sidebar({ ws }: { ws: string }) {
  const t = useTranslations('sidebar');
  const tc = useTranslations('common');
  const me = useMe();
  // 1.2: Admins sehen wartende Konten und offenes Feedback am Eintrag Einstellungen
  const adminBadge = (me.pendingApprovals ?? 0) + (me.openFeedback ?? 0) || undefined;
  const pathname = usePathname();
  const sidebar = useSidebar(ws);
  const favorites = useFavorites(ws);
  const { create } = usePageActions(ws);
  const [trashOpen, setTrashOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [gallery, setGallery] = useState(false);
  useRealtime(ws);
  // Phase 12: auf schmalen Bildschirmen ausklappbar, schließt beim Seitenwechsel
  const mobileOpen = useMobileNav();
  useEffect(() => setMobileNav(false), [pathname]);

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          onClick={() => setMobileNav(false)}
          aria-hidden
          data-testid="mobile-backdrop"
        />
      )}
      <aside
        aria-label="Sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex h-full w-[min(85vw,280px)] shrink-0 flex-col pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)] md:p-0 border-r border-border bg-bg-sidebar transition-transform md:static md:z-auto md:w-60 md:translate-x-0 print:hidden',
          mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full',
        )}
        data-testid="sidebar"
        data-open={mobileOpen ? 'true' : 'false'}
      >
        <div className="px-2 pt-2">
          <WorkspaceSwitcher ws={ws} />
        </div>
        <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
          <div className="mt-1 space-y-px">
            <NavItem
              icon={Search}
              label={t('search')}
              onClick={openQuickSearch}
              testId="nav-search"
              shortcut="Strg K"
            />
            <NavItem
              icon={Home}
              label={t('home')}
              href={`/w/${ws}`}
              active={pathname === `/w/${ws}`}
              testId="nav-home"
            />
            <InboxButton ws={ws} />
            <NavItem
              icon={LayoutTemplate}
              label={t('templates')}
              onClick={() => setGallery(true)}
              testId="nav-templates"
            />
            <NavItem
              icon={Settings}
              label={t('settings')}
              href={adminBadge ? `/w/${ws}/settings/server` : `/w/${ws}/settings`}
              active={pathname.startsWith(`/w/${ws}/settings`)}
              testId="nav-settings"
              badge={adminBadge}
            />
          </div>

          {(favorites.data?.length ?? 0) > 0 && (
            <div className="mt-4">
              <div className="flex h-[26px] items-center gap-1 px-2 text-[12px] font-medium text-fg-subtle">
                <Star className="size-3" />
                {t('favorites')}
              </div>
              {favorites.data!.map((f) => {
                const active = pathname === pageHref(ws, f.id);
                return (
                  <Link
                    key={f.id}
                    href={pageHref(ws, f.id)}
                    className={cn(
                      'flex h-[30px] items-center gap-2 rounded-md px-2 text-[14px] text-fg-muted',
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

          <div className="mt-auto pt-4">
            <NavItem
              icon={Trash2}
              label={t('trash')}
              onClick={() => setTrashOpen(true)}
              testId="nav-trash"
            />
            <NavItem
              icon={FileUp}
              label={t('import')}
              onClick={() => setImportOpen(true)}
              testId="nav-import"
            />
            <NavItem
              icon={MessageSquarePlus}
              label={t('feedback')}
              onClick={() => setFeedbackOpen(true)}
              testId="nav-feedback"
            />
          </div>
        </nav>
        <div className="space-y-1.5 border-t border-border p-2">
          <ThemeSwitch />
          <LanguageSwitch />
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
