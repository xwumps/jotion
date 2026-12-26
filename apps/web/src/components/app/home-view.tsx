'use client';

import { Clock, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useAppearance } from '@/lib/appearance';
import { pageHref, relativeTime } from '@/lib/format';
import { useRecent } from '@/lib/hooks';
import { openNewPage } from '@/lib/new-page-store';
import { useDaySummary } from '@/lib/tool-stats';
import { Dashboard } from '../dashboard/dashboard';
import { PageIcon } from '../page/page-icon';
import { HomeHero } from './home-hero';
import { HomeNews } from './home-news';
import { HomeResume } from './home-resume';
import { HomeSmart } from './home-smart';
import { HomeToday } from './home-today';
import { HomeWeek } from './home-week';

export function HomeView({ ws, status }: { ws: string; status: ReactNode }) {
  const t = useTranslations('home');
  const tc = useTranslations('common');
  const locale = useLocale();
  const recent = useRecent(ws);
  const day = useDaySummary(ws);
  const { hidden } = useAppearance();
  const show = (part: (typeof hidden)[number]) => !hidden.includes(part);

  return (
    <div className="mx-auto max-w-[1100px] px-4 pb-24 pt-4 sm:px-12 sm:pt-10">
      <HomeHero ws={ws} day={day} />
      <HomeNews ws={ws} />
      {show('today') && <HomeToday ws={ws} day={day} />}
      {show('smarthome') && <HomeSmart ws={ws} />}
      {show('week') && <HomeWeek ws={ws} today={day.today} />}
      {show('resume') && <HomeResume ws={ws} today={day.today} />}

      {show('recent') && (
        <section className="mt-10" aria-labelledby="recent-title">
          <h2
            id="recent-title"
            className="mb-3 flex items-center gap-1.5 text-[13px] font-medium text-fg-muted"
          >
            <Clock className="size-3.5" />
            {t('recent')}
          </h2>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {recent.data?.map((p) => (
              <Link
                key={p.id}
                href={pageHref(ws, p.id)}
                className="flex h-[136px] w-[144px] shrink-0 flex-col justify-between rounded-xl border border-border bg-bg-elevated p-3 transition-colors hover:bg-hover"
                data-testid="recent-card"
              >
                <PageIcon icon={p.icon} size={26} />
                <div>
                  <div className="line-clamp-2 text-[14px] font-medium leading-snug">
                    {p.title || tc('untitled')}
                  </div>
                  <div className="mt-1 text-[12px] text-fg-subtle">
                    {relativeTime(p.visitedAt, locale)}
                  </div>
                </div>
              </Link>
            ))}
            <button
              type="button"
              onClick={() => openNewPage()}
              className="flex h-[136px] w-[144px] shrink-0 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border text-[14px] text-fg-muted hover:bg-hover"
              data-testid="home-new-page"
            >
              <Plus className="size-5" />
              {t('newPage')}
            </button>
          </div>
          {recent.data?.length === 0 && (
            <p className="mt-1 text-[14px] text-fg-subtle">{t('recentEmpty')}</p>
          )}
        </section>
      )}

      {show('dashboard') && <Dashboard ws={ws} />}

      <div className="mt-12 max-w-sm">{status}</div>
    </div>
  );
}
