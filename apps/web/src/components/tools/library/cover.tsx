'use client';

import type { LibraryItemDto, LibraryKind } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { BookOpen, Clapperboard, Link2, Podcast, Tv, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { coverColor } from '@/lib/library';

export const KIND_ICONS: Record<LibraryKind, LucideIcon> = {
  link: Link2,
  book: BookOpen,
  movie: Clapperboard,
  series: Tv,
  podcast: Podcast,
};
/** Seitenverhältnis des Covers: hochkant für Bücher und Filme, quadratisch für Podcasts */
const RATIO: Record<LibraryKind, string> = {
  link: 'aspect-[16/10]',
  book: 'aspect-[2/3]',
  movie: 'aspect-[2/3]',
  series: 'aspect-[2/3]',
  podcast: 'aspect-square',
};

type CoverItem = Pick<LibraryItemDto, 'kind' | 'title' | 'author' | 'image' | 'siteName'>;

/** Bild des Eintrags; ohne Bild (oder wenn es nicht lädt) ein Umschlag in fester Farbe mit Titel */
export function Cover({
  item,
  small,
  color = coverColor(item.title),
  className,
}: {
  item: CoverItem;
  /** Nur Symbol statt Titel, wenn keiner hineinpasst */
  small?: boolean;
  color?: string;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const Icon = KIND_ICONS[item.kind];
  if (item.image && broken !== item.image)
    return (
      // Fremde Bilder wie bei Lesezeichen direkt laden, ohne die eigene Adresse mitzuschicken
      <img
        src={item.image}
        alt=""
        referrerPolicy="no-referrer"
        loading="lazy"
        draggable={false}
        onError={() => setBroken(item.image)}
        className={cn('bg-active object-cover', RATIO[item.kind], className)}
      />
    );
  return (
    <span
      aria-hidden
      className={cn(
        'relative block overflow-hidden text-left text-white',
        RATIO[item.kind],
        className,
      )}
      style={{
        background: `linear-gradient(150deg, color-mix(in srgb, ${color} 82%, black), color-mix(in srgb, ${color} 52%, black))`,
      }}
    >
      {item.kind === 'book' && (
        <span className="absolute inset-y-0 left-[5%] w-px bg-black/25 shadow-[1px_0_0_rgba(255,255,255,0.14)]" />
      )}
      {small ? (
        <Icon className="absolute inset-0 m-auto size-5 opacity-90" />
      ) : (
        // Abstand in Prozent gilt so für den Umschlag, nicht für das Element darum
        <span className="absolute inset-0 flex flex-col justify-between p-[9%]">
          <span className="line-clamp-4 break-words pl-[4%] font-serif text-[13px] font-semibold leading-[1.25] [overflow-wrap:anywhere]">
            {item.title}
          </span>
          <span className="flex items-center gap-1 pl-[4%] text-[10px] opacity-80">
            <Icon className="size-3 shrink-0" />
            <span className="truncate">{item.author ?? item.siteName}</span>
          </span>
        </span>
      )}
    </span>
  );
}
