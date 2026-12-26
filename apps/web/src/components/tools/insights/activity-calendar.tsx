'use client';

import { ACTIVITY_METRICS, dayXp, type ActivityDay, type ActivityMetric } from '@jotion/shared';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { YearTiles } from '../charts/year-tiles';
import { VIOLET } from './use-insights';

/** Aktivität des letzten Jahres als Kacheln */
export function ActivityCalendar({
  days,
  today,
  metric,
}: {
  days: ActivityDay[];
  today: string;
  /** Nur diese Zahl; null: alles zusammen */
  metric: ActivityMetric | null;
}) {
  const t = useTranslations('insights');
  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  return (
    <YearTiles
      today={today}
      color={VIOLET}
      value={(day) => {
        const d = byDay.get(day);
        return d ? (metric ? d[metric] : dayXp(d)) : 0;
      }}
      describe={(day) => {
        const d = byDay.get(day);
        const parts = d
          ? ACTIVITY_METRICS.filter((m) => d[m]).map((m) => t(`amount.${m}`, { count: d[m] }))
          : [];
        return parts.join(', ') || t('nothing');
      }}
      less={t('less')}
      more={t('more')}
      testId="insights"
    />
  );
}
