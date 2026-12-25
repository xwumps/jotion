'use client';

import type { Badge, BadgeId } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Blocks,
  BookMarked,
  BookOpen,
  Brain,
  CalendarHeart,
  Check,
  CheckCheck,
  Trophy,
  Crosshair,
  FilePen,
  Files,
  Flame,
  Gem,
  Hourglass,
  Layers,
  Library,
  Medal,
  Mountain,
  Repeat,
  Rocket,
  Sprout,
  Sunrise,
  Timer,
  TreeDeciduous,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

const ICONS: Record<BadgeId, LucideIcon> = {
  pages1: FilePen,
  pages2: Files,
  pages3: Library,
  cards1: Layers,
  cards2: Brain,
  cards3: Gem,
  focus1: Timer,
  focus2: Hourglass,
  focus3: Mountain,
  habits1: Sprout,
  habits2: Repeat,
  habits3: TreeDeciduous,
  tasks1: Check,
  tasks2: CheckCheck,
  tasks3: Rocket,
  streak1: Flame,
  streak2: Medal,
  streak3: Trophy,
  days: CalendarHeart,
  allround: Blocks,
  focusDay: Crosshair,
  cardsDay: Zap,
  early: Sunrise,
  journal: BookMarked,
};

export function BadgeGrid({ badges }: { badges: Badge[] }) {
  const t = useTranslations('insights.badges');
  const locale = useLocale();
  const n = new Intl.NumberFormat(locale);
  return (
    <ul
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4"
      data-testid="insights-badges"
    >
      {badges.map((b) => {
        const Icon = ICONS[b.id] ?? BookOpen;
        return (
          <li
            key={b.id}
            className={cn(
              'flex items-start gap-3 rounded-xl p-3',
              b.done
                ? 'bg-[color-mix(in_srgb,var(--c-purple)_9%,transparent)]'
                : 'border border-border',
            )}
            data-testid={`badge-${b.id}`}
            data-done={b.done}
          >
            <span
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-full',
                b.done ? 'bg-[var(--c-purple)] text-white' : 'bg-hover text-fg-subtle',
              )}
            >
              <Icon className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium leading-tight">
                {t(`${b.id}.name`)}
              </span>
              <span className="mt-0.5 block text-[12px] leading-snug text-fg-muted">
                {t(`${b.id}.hint`)}
              </span>
              {!b.done && (
                <span className="mt-2 flex items-center gap-2">
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-hover">
                    <span
                      className="block h-full rounded-full bg-[var(--c-purple)]"
                      style={{ width: `${(b.value / b.goal) * 100}%` }}
                    />
                  </span>
                  <span className="text-[11px] tabular-nums text-fg-subtle">
                    {n.format(b.value)}/{n.format(b.goal)}
                  </span>
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
