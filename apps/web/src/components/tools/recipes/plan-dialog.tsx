'use client';

import { MEAL_SLOTS, type MealSlot, type RecipeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Minus, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { addDays, dayNum } from '@/components/database/views/dates';
import { recipesHref } from '@/lib/recipes';
import { Dialog, DialogContent } from '../../ui/dialog';
import { IconButton } from '../../ui/icon-button';
import { localDay } from '../use-habits';
import { primaryButton } from './recipes-shell';
import { useMealActions } from './use-recipes';

/** Kalendertag in Worten, unabhängig von der Zeitzone des Browsers */
export const dayLabel = (day: string, locale: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    new Date(dayNum(day) * 86_400_000),
  );

export function Stepper({
  value,
  label,
  onChange,
  testId,
}: {
  value: number;
  label: string;
  onChange: (n: number) => void;
  testId: string;
}) {
  const t = useTranslations('recipes');
  return (
    <div className="flex items-center gap-1 rounded-xl bg-active p-1">
      <IconButton
        className="size-8 bg-bg-elevated touch:size-10"
        aria-label={t('less')}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
        data-testid={`${testId}-less`}
      >
        <Minus />
      </IconButton>
      <span className="min-w-[96px] px-1 text-center text-[14px]" aria-live="polite">
        <b className="tabular-nums" data-testid={testId}>
          {value}
        </b>{' '}
        {label}
      </span>
      <IconButton
        className="size-8 bg-bg-elevated touch:size-10"
        aria-label={t('moreOf')}
        disabled={value >= 200}
        onClick={() => onChange(value + 1)}
        data-testid={`${testId}-more`}
      >
        <Plus />
      </IconButton>
    </div>
  );
}

/** Tag (ab heute) und Mahlzeit antippen */
export function DayAndSlot({
  day,
  slot,
  from,
  onDay,
  onSlot,
}: {
  day: string;
  slot: MealSlot;
  /** Erster gezeigter Tag */
  from: string;
  onDay: (day: string) => void;
  onSlot: (slot: MealSlot) => void;
}) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const choice = (on: boolean) =>
    cn(
      'rounded-xl border text-center transition-colors',
      on
        ? 'border-transparent bg-[color-mix(in_srgb,var(--c-orange)_24%,transparent)] font-semibold'
        : 'border-border hover:bg-hover',
    );
  return (
    <>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label={t('day')}>
        {Array.from({ length: 14 }, (_, i) => addDays(from, i)).map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === day}
            aria-label={dayLabel(d, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
            onClick={() => onDay(d)}
            className={cn(choice(d === day), 'flex h-12 flex-col items-center justify-center')}
            data-testid={`plan-day-${d}`}
          >
            <span className="text-[11px] text-fg-muted">
              {dayLabel(d, locale, { weekday: 'short' })}
            </span>
            <span className="text-[14px] tabular-nums">
              {dayLabel(d, locale, { day: 'numeric' }).replace('.', '')}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5" role="group" aria-label={t('meal')}>
        {MEAL_SLOTS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={s === slot}
            onClick={() => onSlot(s)}
            className={cn(choice(s === slot), 'h-10 text-[14px] touch:h-11')}
            data-testid={`plan-slot-${s}`}
          >
            {t(`slots.${s}`)}
          </button>
        ))}
      </div>
    </>
  );
}

/** Ein Rezept auf den Wochenplan setzen */
export function PlanDialog({
  ws,
  recipe,
  servings: initial,
  onClose,
}: {
  ws: string;
  recipe: RecipeDto;
  servings?: number;
  onClose: () => void;
}) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const router = useRouter();
  const today = localDay();
  const [day, setDay] = useState(today);
  const [slot, setSlot] = useState<MealSlot>('dinner');
  const [servings, setServings] = useState(initial ?? recipe.servings ?? 4);
  const { add } = useMealActions(ws);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('planTitle', { title: recipe.title })}
        className="max-w-[420px]"
        data-testid="plan-dialog"
      >
        <DayAndSlot day={day} slot={slot} from={today} onDay={setDay} onSlot={setSlot} />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <Stepper
            value={servings}
            label={recipe.servingsUnit ?? t('servingsCount', { count: servings })}
            onChange={setServings}
            testId="plan-servings"
          />
          <button
            type="button"
            className={cn(primaryButton, 'max-sm:flex-1')}
            disabled={add.isPending}
            onClick={() =>
              add.mutate(
                { day, slot, servings, meal: { recipeId: recipe.id } },
                {
                  onSuccess: () => {
                    toast.success(
                      t('planned', { day: dayLabel(day, locale, { weekday: 'long' }) }),
                      {
                        action: {
                          label: t('tabs.plan'),
                          onClick: () => router.push(recipesHref(ws, 'plan')),
                        },
                      },
                    );
                    onClose();
                  },
                },
              )
            }
            data-testid="plan-save"
          >
            {t('plan')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
