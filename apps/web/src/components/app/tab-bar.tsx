'use client';

import { cn } from '@jotion/ui';
import {
  CalendarDays,
  CircleCheckBig,
  Home,
  LayoutGrid,
  Plus,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { openQuickCapture } from '@/lib/quick-capture-store';
import { useToolStats } from '@/lib/tool-stats';
import { toolHref } from '@/lib/tools';

/**
 * Leiste unten auf schmalen Bildschirmen: die wichtigsten Orte mit dem Daumen erreichbar. Auf Seiten
 * fehlt sie, dort gehört der Platz dem Text und seiner Werkzeugleiste.
 */
export function TabBar({ ws }: { ws: string }) {
  const pathname = usePathname();
  if (/^\/w\/[^/]+\/p\//.test(pathname)) return null;
  return <Tabs ws={ws} pathname={pathname} />;
}

function Tabs({ ws, pathname }: { ws: string; pathname: string }) {
  const t = useTranslations('tabBar');
  const stats = useToolStats(ws);
  const apps = toolHref(ws);
  const calendar = toolHref(ws, 'calendar');
  const tasks = toolHref(ws, 'tasks');
  const at = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const tab = (
    id: string,
    href: string,
    Icon: LucideIcon,
    active: boolean,
    badge?: number | null,
  ) => (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg active:bg-hover',
        active ? 'text-accent' : 'text-fg-muted',
      )}
      data-testid={`tab-${id}`}
    >
      <span className="relative">
        <Icon className="size-[22px]" strokeWidth={active ? 2.3 : 1.9} aria-hidden />
        {!!badge && (
          <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-[var(--c-red)] px-1 text-center text-[10px] font-semibold leading-4 text-white">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </span>
      <span className="max-w-full truncate text-[11px] font-medium">{t(id)}</span>
    </Link>
  );
  return (
    <nav
      aria-label={t('label')}
      className="jt-tabbar flex h-[calc(56px+env(safe-area-inset-bottom))] shrink-0 items-stretch gap-0.5 border-t border-border bg-bg-elevated px-1.5 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
      data-testid="tab-bar"
    >
      {tab('home', `/w/${ws}`, Home, pathname === `/w/${ws}`)}
      {tab('calendar', calendar, CalendarDays, at(calendar))}
      <div className="flex flex-1 items-center justify-center">
        <button
          type="button"
          onClick={() => openQuickCapture()}
          aria-label={t('add')}
          className="flex size-11 items-center justify-center rounded-full bg-accent text-white shadow-md transition-transform active:scale-90"
          data-testid="tab-add"
        >
          <Plus className="size-6" />
        </button>
      </div>
      {tab('tasks', tasks, CircleCheckBig, at(tasks), stats.tasks?.badge)}
      {tab('apps', apps, LayoutGrid, at(apps) && !at(calendar) && !at(tasks))}
    </nav>
  );
}
