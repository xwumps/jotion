'use client';

import { cn } from '@jotion/ui';
import { Menu } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { setMobileNav } from '@/lib/mobile-nav-store';
import { useMe } from './providers';

/** Öffnet auf schmalen Bildschirmen die Seitenleiste */
export function MobileMenuButton({ className }: { className?: string }) {
  const t = useTranslations('sidebar');
  return (
    <button
      type="button"
      onClick={() => setMobileNav(true)}
      aria-label={t('openMenu')}
      className={cn(
        'jt-hit shrink-0 rounded-md p-1.5 text-fg-muted hover:bg-hover touch:p-2 md:hidden print:hidden',
        className,
      )}
      data-testid="mobile-menu"
    >
      <Menu className="size-5" />
    </button>
  );
}

/**
 * Phase 12: Kopfzeile auf schmalen Bildschirmen mit Menü-Knopf für die Seitenleiste. Seiten und
 * Werkzeuge haben eine eigene Kopfzeile mit diesem Knopf, dort wäre eine zweite Zeile nur im Weg.
 */
export function MobileBar({ ws }: { ws: string }) {
  const me = useMe();
  const pathname = usePathname();
  if (/^\/w\/[^/]+\/(p|tools)\/[^/]+/.test(pathname)) return null;
  const name = me.workspaces.find((w) => w.id === ws)?.name ?? '';
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-2 md:hidden print:hidden">
      <MobileMenuButton />
      <span className="truncate text-[14px] font-medium">{name}</span>
    </div>
  );
}
