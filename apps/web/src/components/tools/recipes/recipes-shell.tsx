'use client';

import type { RecipeSummaryDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CalendarRange, ShoppingBasket } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { apiGet } from '@/lib/api-client';
import { qk } from '@/lib/query-keys';
import { recipesHref } from '@/lib/recipes';
import { ToolPage } from '../tool-page';
import { localDay } from '../use-habits';

export const primaryButton =
  'flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-11 [&_svg]:size-4';
export const ghostButton =
  'flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-[14px] font-medium hover:bg-hover disabled:opacity-60 touch:h-11 [&_svg]:size-4';
export const pill = (on: boolean) =>
  cn(
    'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] transition-colors touch:h-10 [&_svg]:size-3.5',
    on
      ? 'border-transparent bg-[color-mix(in_srgb,var(--app)_20%,transparent)] font-medium'
      : 'border-border text-fg-muted hover:bg-hover',
  );
export const APP = { ['--app' as string]: 'var(--c-orange)' };

const TABS = [
  { id: 'recipes', sub: undefined, icon: BookOpen },
  { id: 'plan', sub: 'plan', icon: CalendarRange },
  { id: 'shopping', sub: 'shopping', icon: ShoppingBasket },
] as const;
export type RecipesTab = (typeof TABS)[number]['id'];

/** Rahmen der drei Bereiche: Rezepte, Wochenplan, Einkaufsliste */
export function RecipesShell({
  ws,
  tab,
  children,
}: {
  ws: string;
  tab: RecipesTab;
  children: ReactNode;
}) {
  const t = useTranslations('recipes');
  const day = localDay();
  const { data } = useQuery({
    queryKey: [...qk.recipes(ws), 'summary', day],
    queryFn: () => apiGet<RecipeSummaryDto>(`/workspaces/${ws}/recipes/summary?day=${day}`),
    staleTime: 60_000,
  });
  return (
    <ToolPage ws={ws} id="recipes" wide>
      <div className="mx-auto w-full max-w-[1120px] px-4 pb-24 pt-2 sm:px-10" style={APP}>
        <nav
          aria-label={t('sections')}
          className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-active p-1 sm:inline-grid"
        >
          {TABS.map(({ id, sub, icon: Icon }) => (
            <Link
              key={id}
              href={recipesHref(ws, sub)}
              aria-current={tab === id ? 'page' : undefined}
              className={cn(
                'flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-[14px] transition-colors sm:px-4 touch:h-11',
                tab === id
                  ? 'bg-bg-elevated font-semibold shadow-sm'
                  : 'font-medium text-fg-muted hover:text-fg',
              )}
              data-testid={`recipes-tab-${id}`}
            >
              <Icon
                className={cn(
                  'size-4 shrink-0 max-[380px]:hidden',
                  tab === id && 'text-[var(--app)]',
                )}
              />
              <span className="truncate">{t(`tabs.${id}`)}</span>
              {id === 'shopping' && !!data?.shopping && (
                <span className="rounded-full bg-[color-mix(in_srgb,var(--app)_22%,transparent)] px-1.5 text-[12px] font-semibold tabular-nums">
                  {data.shopping}
                </span>
              )}
            </Link>
          ))}
        </nav>
        {children}
      </div>
    </ToolPage>
  );
}
