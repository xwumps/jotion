'use client';

import type { CardDeckDto } from '@jotion/shared';
import { Keyboard, ListChecks, Shapes, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { bestResult, GAME_MODES, type GameMode } from '@/lib/card-games';
import { toolHref } from '@/lib/tools';
import { Select } from '../../ui/select';

const LOOK: Record<GameMode, { icon: LucideIcon; color: string }> = {
  quiz: { icon: ListChecks, color: 'purple' },
  type: { icon: Keyboard, color: 'blue' },
  match: { icon: Shapes, color: 'orange' },
};

/** Auswahl der Lernspiele, für einen Stapel oder alle */
export function Games({ ws, decks }: { ws: string; decks: CardDeckDto[] }) {
  const t = useTranslations('cards.play');
  const [deck, setDeck] = useState('');
  const [best, setBest] = useState<Partial<Record<GameMode, number>>>({});
  useEffect(
    () => setBest(Object.fromEntries(GAME_MODES.map((m) => [m, bestResult(m, deck || undefined)]))),
    [deck],
  );
  const filled = decks.filter((d) => d.total);
  if (!filled.length) return null;
  return (
    <section className="mt-8" data-testid="cards-games">
      <div className="mb-3 flex items-center gap-3">
        <h2 className="text-[15px] font-semibold">{t('title')}</h2>
        {filled.length > 1 && (
          <Select
            value={deck}
            onChange={(e) => setDeck(e.target.value)}
            aria-label={t('deck')}
            className="ml-auto h-8 max-w-[220px] rounded-md border border-border bg-bg px-2 text-[13px]"
            data-testid="play-deck"
          >
            <option value="">{t('allDecks')}</option>
            {filled.map((d) => (
              <option key={d.pageId} value={d.pageId}>
                {d.title || t('untitled')}
              </option>
            ))}
          </Select>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {GAME_MODES.map((mode) => {
          const { icon: Icon, color } = LOOK[mode];
          const top = best[mode];
          return (
            <Link
              key={mode}
              href={`${toolHref(ws, 'cards')}/play?${new URLSearchParams({ mode, ...(deck ? { deck } : {}) })}`}
              className="jt-app-card flex flex-col gap-1 p-4 outline-none focus-visible:ring-2 focus-visible:ring-accent"
              style={{ ['--app' as string]: `var(--c-${color})` }}
              data-testid={`play-${mode}`}
            >
              <Icon className="mb-1 size-7 text-[var(--app)]" aria-hidden />
              <span className="text-[15px] font-semibold">{t(`modes.${mode}.name`)}</span>
              <span className="text-[13px] leading-snug text-fg-muted">
                {t(`modes.${mode}.hint`)}
              </span>
              {top !== undefined && (
                <span className="mt-auto pt-2 text-[12px] font-medium tabular-nums text-[var(--app)]">
                  {mode === 'match'
                    ? t('bestTime', { seconds: (top / 10).toFixed(1) })
                    : t('bestPoints', { count: top })}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
