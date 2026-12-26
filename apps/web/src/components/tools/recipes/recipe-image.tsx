'use client';

import type { RecipeCategory, RecipeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  CakeSlice,
  Cookie,
  Croissant,
  CupSoda,
  IceCreamBowl,
  Salad,
  Soup,
  UtensilsCrossed,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { coverColor } from '@/lib/library';

export const CATEGORY_ICONS: Record<RecipeCategory, LucideIcon> = {
  main: UtensilsCrossed,
  breakfast: Croissant,
  soup: Soup,
  salad: Salad,
  side: Wheat,
  snack: Cookie,
  baking: CakeSlice,
  dessert: IceCreamBowl,
  drink: CupSoda,
};

/** Bild des Rezepts; ohne Bild (oder wenn es nicht lädt) eine ruhige Fläche in fester Farbe */
export function RecipeImage({
  recipe,
  icon = 56,
  className,
}: {
  recipe: Pick<RecipeDto, 'title' | 'image'> & { category?: RecipeCategory | null };
  /** Größe des Symbols ohne Bild */
  icon?: number;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const { image } = recipe;
  if (image && broken !== image)
    return (
      <img
        src={image}
        alt=""
        referrerPolicy="no-referrer"
        loading="lazy"
        draggable={false}
        onError={() => setBroken(image)}
        className={cn('bg-active object-cover', className)}
      />
    );
  const Icon = CATEGORY_ICONS[recipe.category ?? 'main'];
  const color = coverColor(recipe.title);
  return (
    <span
      aria-hidden
      className={cn('flex items-center justify-center overflow-hidden', className)}
      style={{
        color,
        background: `radial-gradient(120% 120% at 20% 0%, color-mix(in srgb, ${color} 34%, var(--bg-elevated)), color-mix(in srgb, ${color} 14%, var(--bg-elevated)))`,
      }}
    >
      <Icon style={{ width: icon, height: icon }} strokeWidth={1.4} />
    </span>
  );
}
