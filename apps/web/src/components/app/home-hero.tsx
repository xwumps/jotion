'use client';

import { cn } from '@jotion/ui';
import { CalendarCheck, ListPlus, Palette, SquarePen, Timer } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { bannerFor, useAppearance } from '@/lib/appearance';
import { useOpenDay } from '@/lib/journal';
import { openNewPage } from '@/lib/new-page-store';
import { openQuickCapture } from '@/lib/quick-capture-store';
import type { DaySummary } from '@/lib/tool-stats';
import { toolHref } from '@/lib/tools';
import { Greeting } from '../greeting';
import { Tooltip } from '../ui/tooltip';
import { useMe } from './providers';

/** Kopf der Startseite: Datum, Begrüßung, der Tag in einem Satz und die häufigsten Handgriffe */
export function HomeHero({ ws, day }: { ws: string; day: DaySummary }) {
  const t = useTranslations('home');
  const locale = useLocale();
  const me = useMe();
  const openDay = useOpenDay(ws);
  const now = new Date();
  const banner = bannerFor(useAppearance().banner, now.getHours());
  const plain = banner === 'none';
  const parts = [
    day.tasks && t('sum.tasks', { count: day.tasks }),
    day.events && t('sum.events', { count: day.events }),
    day.overdue.length && t('sum.overdue', { count: day.overdue.length }),
    day.cards && t('sum.cards', { count: day.cards }),
  ].filter(Boolean) as string[];

  const pill = cn(
    'inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-colors',
    plain
      ? 'border border-border hover:bg-hover'
      : 'bg-white/18 text-white backdrop-blur-md hover:bg-white/28',
  );
  const action = (icon: ReactNode, label: string, run: () => void, id: string) => (
    <button type="button" className={pill} onClick={run} data-testid={id}>
      {icon}
      {label}
    </button>
  );

  return (
    <header
      className={cn(
        'group relative rounded-3xl',
        plain ? 'pt-6' : 'jt-banner px-6 py-7 sm:px-9 sm:py-9',
      )}
      data-banner={banner}
      data-testid="home-hero"
      suppressHydrationWarning
    >
      {!plain && <div className="jt-banner-shade" />}
      <p
        className={cn('text-[14px] font-medium', plain ? 'text-fg-muted' : 'text-white/85')}
        suppressHydrationWarning
      >
        {new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(
          now,
        )}
      </p>
      <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-[-0.02em] sm:text-[38px]">
        <Greeting />, {me.user.name.split(' ')[0]}
      </h1>
      <p
        className={cn('mt-1.5 min-h-6 text-[15px]', plain ? 'text-fg-muted' : 'text-white/90')}
        data-testid="home-summary"
      >
        {!day.loading &&
          (parts.length
            ? t('sum.line', { parts: new Intl.ListFormat(locale).format(parts) })
            : t('sum.free'))}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        {action(
          <ListPlus className="size-4" />,
          t('act.task'),
          () => openQuickCapture(),
          'home-task',
        )}
        {action(<SquarePen className="size-4" />, t('newPage'), () => openNewPage(), 'home-page')}
        {action(
          <CalendarCheck className="size-4" />,
          t('act.journal'),
          () => void openDay(),
          'home-journal',
        )}
        <Link href={toolHref(ws, 'focus')} className={pill}>
          <Timer className="size-4" />
          {t('act.focus')}
        </Link>
      </div>
      <Tooltip label={t('customize')}>
        <Link
          href={`/w/${ws}/settings/appearance`}
          aria-label={t('customize')}
          className={cn(
            'absolute right-4 top-4 flex size-9 items-center justify-center rounded-full transition-opacity group-hover:opacity-100 focus-visible:opacity-100 touch:opacity-100 md:opacity-0',
            plain ? 'hover:bg-hover' : 'bg-white/18 text-white hover:bg-white/28',
          )}
          data-testid="home-customize"
        >
          <Palette className="size-4" />
        </Link>
      </Tooltip>
    </header>
  );
}
