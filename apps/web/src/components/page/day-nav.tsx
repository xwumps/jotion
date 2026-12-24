'use client';

import type { JournalNavDto } from '@jotion/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { pageHref } from '@/lib/format';
import { useOpenDay } from '@/lib/journal';
import { toolHref } from '@/lib/tools';
import { dayKey } from '../ui/date-picker';

const item =
  'flex h-7 items-center gap-1 rounded-md px-1.5 text-fg-subtle hover:bg-hover hover:text-fg touch:h-9';

/** In einer Tagesnotiz: zur Notiz davor und danach (nach der letzten: zu heute) */
export function DayNav({ ws, nav }: { ws: string; nav: JournalNavDto }) {
  const t = useTranslations('journal');
  const locale = useLocale();
  const openDay = useOpenDay(ws);
  // Erst im Browser: der Server kennt die Zeitzone des Nutzers nicht
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(dayKey(new Date())), []);
  const short = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  return (
    <nav
      aria-label={t('nav')}
      className="-ml-1.5 mt-1 flex items-center gap-1 text-[13px] print:hidden"
      data-testid="day-nav"
    >
      {nav.prev && (
        <Link
          href={pageHref(ws, nav.prev.pageId)}
          className={item}
          aria-label={t('prev', { day: short(nav.prev.date) })}
          data-testid="day-prev"
        >
          <ChevronLeft className="size-4" />
          {short(nav.prev.date)}
        </Link>
      )}
      <Link href={toolHref(ws, 'journal')} className={item} data-testid="day-calendar">
        {t('calendar')}
      </Link>
      {nav.next ? (
        <Link
          href={pageHref(ws, nav.next.pageId)}
          className={item}
          aria-label={t('next', { day: short(nav.next.date) })}
          data-testid="day-next"
        >
          {short(nav.next.date)}
          <ChevronRight className="size-4" />
        </Link>
      ) : (
        today &&
        nav.date < today && (
          <button
            type="button"
            onClick={() => void openDay(today)}
            className={item}
            data-testid="day-today"
          >
            {t('today')}
            <ChevronRight className="size-4" />
          </button>
        )
      )}
    </nav>
  );
}
