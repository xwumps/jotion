'use client';

import { MEAL_SLOTS, type MealDto, type MealSlot, type RecipeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  PencilLine,
  Plus,
  Search,
  ShoppingBasket,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type DragEvent } from 'react';
import { addDays, weekStart } from '@/components/database/views/dates';
import { errorMessage } from '@/lib/api-client';
import { filterRecipes, NO_RECIPE_FILTER, recipesHref } from '@/lib/recipes';
import { autoFocusSearch } from '@/lib/touch';
import { Dialog, DialogContent } from '../../ui/dialog';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { localDay } from '../use-habits';
import { dayLabel, DayAndSlot, Stepper } from './plan-dialog';
import { RecipeImage } from './recipe-image';
import { ghostButton, primaryButton, RecipesShell } from './recipes-shell';
import { ToShoppingDialog, type ShoppingSource } from './to-shopping-dialog';
import { useMealActions, useMeals, useRecipes } from './use-recipes';

type Place = { day: string; slot: MealSlot };
/** Was gerade gezogen wird; dataTransfer ist beim Darüberziehen nicht lesbar */
type Dragged = { mealId: string } | { recipeId: string; servings: number | null };

export function PlanView({ ws }: { ws: string }) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const today = localDay();
  const [start, setStart] = useState(() => weekStart(today));
  const end = addDays(start, 6);
  const meals = useMeals(ws, start, end);
  const recipes = useRecipes(ws);
  const actions = useMealActions(ws);
  const [picking, setPicking] = useState<Place | null>(null);
  const [editing, setEditing] = useState<MealDto | null>(null);
  const [sources, setSources] = useState<ShoppingSource[] | null>(null);
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const list = useMemo(() => meals.data ?? [], [meals.data]);
  const all = useMemo(() => recipes.data ?? [], [recipes.data]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  // Was schon vorbei ist, muss niemand mehr einkaufen
  const needed = useMemo(
    () =>
      list
        .filter((m) => m.recipeId && m.day >= today)
        .flatMap((m): ShoppingSource[] => {
          const r = all.find((x) => x.id === m.recipeId);
          return r?.ingredients.length
            ? [
                {
                  id: r.id,
                  ingredients: r.ingredients,
                  factor: m.servings && r.servings ? m.servings / r.servings : 1,
                },
              ]
            : [];
        }),
    [list, all, today],
  );
  /** Vorschläge zum Ziehen: Favoriten und lange nicht Gekochtes, was noch nicht auf dem Plan steht */
  const ideas = useMemo(
    () =>
      filterRecipes(all, { ...NO_RECIPE_FILTER, sort: 'forgotten' })
        .filter((r) => !list.some((m) => m.recipeId === r.id))
        .sort((a, b) => Number(b.favorite) - Number(a.favorite))
        .slice(0, 12),
    [all, list],
  );

  const drop = (place: Place) => {
    setOver(null);
    setDragged(null);
    if (!dragged) return;
    if ('mealId' in dragged) {
      const meal = list.find((m) => m.id === dragged.mealId);
      if (meal && (meal.day !== place.day || meal.slot !== place.slot))
        actions.update.mutate({ id: meal.id, ...place });
    } else
      actions.add.mutate({
        ...place,
        meal: { recipeId: dragged.recipeId },
        ...(dragged.servings ? { servings: dragged.servings } : {}),
      });
  };
  const dragProps = (what: Dragged, name: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData('text/plain', name);
      e.dataTransfer.effectAllowed = 'move';
      setDragged(what);
    },
    onDragEnd: () => {
      setDragged(null);
      setOver(null);
    },
  });

  return (
    <RecipesShell ws={ws} tab="plan">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <IconButton
          className="size-9 touch:size-11"
          aria-label={t('weekBefore')}
          onClick={() => setStart(addDays(start, -7))}
          data-testid="plan-prev"
        >
          <ChevronLeft />
        </IconButton>
        <h2 className="text-[18px] font-bold tabular-nums sm:text-[20px]">
          {dayLabel(start, locale, { day: 'numeric', month: 'short' })} {t('until')}{' '}
          {dayLabel(end, locale, { day: 'numeric', month: 'short' })}
        </h2>
        <IconButton
          className="size-9 touch:size-11"
          aria-label={t('weekAfter')}
          onClick={() => setStart(addDays(start, 7))}
          data-testid="plan-next"
        >
          <ChevronRight />
        </IconButton>
        {start !== weekStart(today) && (
          <button type="button" className={ghostButton} onClick={() => setStart(weekStart(today))}>
            {t('thisWeek')}
          </button>
        )}
        <button
          type="button"
          className={cn(primaryButton, 'ml-auto max-sm:w-full')}
          disabled={!needed.length}
          onClick={() => setSources(needed)}
          data-testid="plan-to-shopping"
        >
          <ShoppingBasket />
          {t('weekToShopping')}
        </button>
      </div>
      {meals.isError && (
        <p className="mb-4 text-[14px] text-fg-muted">{errorMessage(meals.error)}</p>
      )}

      <div
        className="grid gap-3 lg:grid-cols-7 lg:gap-2"
        data-testid="plan-week"
        aria-busy={meals.isLoading}
      >
        {days.map((day) => (
          <section
            key={day}
            className={cn(
              'rounded-2xl border p-2.5 lg:p-2',
              day === today
                ? 'border-[color-mix(in_srgb,var(--app)_55%,var(--border))] bg-[color-mix(in_srgb,var(--app)_6%,transparent)]'
                : 'border-border',
              day < today && 'opacity-65',
              // Am Handy steht so der heutige Tag oben statt leerer vergangener
              day < today &&
                start === weekStart(today) &&
                !list.some((m) => m.day === day) &&
                'max-lg:hidden',
            )}
            aria-label={dayLabel(day, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
          >
            <h3 className="mb-2 flex items-baseline gap-1.5 px-1 text-[14px]">
              <span className={cn('font-semibold', day === today && 'text-[var(--app)]')}>
                <span className="lg:hidden">{dayLabel(day, locale, { weekday: 'long' })}</span>
                <span className="hidden lg:inline">
                  {dayLabel(day, locale, { weekday: 'short' })}
                </span>
              </span>
              <span className="tabular-nums text-fg-muted">
                {dayLabel(day, locale, { day: 'numeric' }).replace('.', '')}
              </span>
            </h3>
            <div className="grid gap-1.5 sm:max-lg:grid-cols-3">
              {MEAL_SLOTS.map((slot) => {
                const key = `${day}-${slot}`;
                const here = list.filter((m) => m.day === day && m.slot === slot);
                return (
                  <div
                    key={slot}
                    onDragOver={(e) => {
                      if (!dragged) return;
                      e.preventDefault();
                      setOver(key);
                    }}
                    onDragLeave={() => setOver((o) => (o === key ? null : o))}
                    onDrop={(e) => {
                      e.preventDefault();
                      drop({ day, slot });
                    }}
                    className={cn(
                      'group/slot flex min-h-11 flex-col gap-1 rounded-xl p-1.5 transition-colors lg:min-h-[92px]',
                      over === key
                        ? 'bg-[color-mix(in_srgb,var(--app)_22%,transparent)]'
                        : 'bg-bg-sidebar',
                    )}
                    data-testid={`plan-cell-${key}`}
                  >
                    <div className="flex items-center justify-between pl-1">
                      <span className="text-[12px] text-fg-muted">{t(`slots.${slot}`)}</span>
                      <button
                        type="button"
                        onClick={() => setPicking({ day, slot })}
                        aria-label={t('planAdd', {
                          slot: t(`slots.${slot}`),
                          day: dayLabel(day, locale, { weekday: 'long' }),
                        })}
                        className={cn(
                          'flex size-7 items-center justify-center rounded-lg text-fg-subtle hover:bg-hover hover:text-fg touch:size-9',
                          here.length > 0 &&
                            'opacity-0 focus-visible:opacity-100 group-hover/slot:opacity-100 touch:opacity-100',
                        )}
                        data-testid={`plan-add-${key}`}
                      >
                        <Plus className="size-4" />
                      </button>
                    </div>
                    {here.map((m) => (
                      // Kein <button>: Den lässt Firefox nicht ziehen
                      <div
                        key={m.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setEditing(m)}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter' && e.key !== ' ') return;
                          e.preventDefault();
                          setEditing(m);
                        }}
                        {...dragProps({ mealId: m.id }, m.title)}
                        className="cursor-pointer overflow-hidden rounded-lg border border-border bg-bg-elevated text-left shadow-sm transition hover:border-[color-mix(in_srgb,var(--app)_50%,var(--border))] max-lg:flex max-lg:items-center"
                        data-testid="plan-meal"
                      >
                        {m.recipeId && (
                          <RecipeImage
                            recipe={{
                              title: m.title,
                              image: m.image,
                              category: all.find((r) => r.id === m.recipeId)?.category,
                            }}
                            icon={24}
                            className="shrink-0 max-lg:size-11 lg:h-[58px] lg:w-full"
                          />
                        )}
                        <span className="flex min-w-0 items-start gap-1 px-2 py-1.5">
                          <span className="line-clamp-2 min-w-0 flex-1 text-[13px] font-medium leading-tight [overflow-wrap:anywhere] lg:line-clamp-3">
                            {m.title}
                          </span>
                          {m.private && (
                            <Lock className="mt-0.5 size-3 shrink-0 text-fg-subtle" aria-hidden />
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {ideas.length > 0 && (
        <section className="mt-9">
          <h2 className="text-[16px] font-semibold">{t('planIdeas')}</h2>
          <p className="mb-3 text-[13px] text-fg-muted">
            <span className="touch:hidden">{t('planIdeasDrag')}</span>
            <span className="hidden touch:inline">{t('planIdeasTap')}</span>
          </p>
          <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {ideas.map((r) => (
              <li key={r.id} className="w-[132px] shrink-0">
                <Link
                  href={recipesHref(ws, r.id)}
                  {...dragProps({ recipeId: r.id, servings: r.servings }, r.title)}
                  className="block cursor-grab active:cursor-grabbing"
                  data-testid="plan-idea"
                  data-title={r.title}
                >
                  <RecipeImage recipe={r} icon={34} className="aspect-[4/3] w-full rounded-xl" />
                  <span className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-tight">
                    {r.title}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {picking && (
        <PickDialog
          place={picking}
          recipes={all}
          onPick={(meal, servings) =>
            actions.add.mutate(
              { ...picking, meal, ...(servings ? { servings } : {}) },
              { onSuccess: () => setPicking(null) },
            )
          }
          onClose={() => setPicking(null)}
        />
      )}
      {editing && (
        <MealDialog
          ws={ws}
          meal={editing}
          recipe={all.find((r) => r.id === editing.recipeId)}
          from={start}
          actions={actions}
          onClose={() => setEditing(null)}
        />
      )}
      {sources && <ToShoppingDialog ws={ws} sources={sources} onClose={() => setSources(null)} />}
    </RecipesShell>
  );
}

function PickDialog({
  place,
  recipes,
  onPick,
  onClose,
}: {
  place: Place;
  recipes: RecipeDto[];
  onPick: (meal: { recipeId: string } | { text: string }, servings?: number | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const [text, setText] = useState('');
  const found = filterRecipes(recipes, { ...NO_RECIPE_FILTER, text }).slice(0, 40);
  const free = text.trim();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${t(`slots.${place.slot}`)}, ${dayLabel(place.day, locale, { weekday: 'long', day: 'numeric', month: 'long' })}`}
        className="top-[8dvh] max-w-[460px]"
        data-testid="plan-pick"
      >
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            if (free) onPick({ text: free });
          }}
        >
          <label className="relative block">
            <Search
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle"
              aria-hidden
            />
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('planSearch')}
              aria-label={t('planSearch')}
              maxLength={200}
              autoFocus={autoFocusSearch()}
              className={cn(inputClass, 'h-10 pl-9 touch:h-12 touch:text-[16px]')}
              data-testid="plan-search"
            />
          </label>
          {free && (
            <button
              type="submit"
              className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-[15px] hover:bg-hover"
              data-testid="plan-free"
            >
              <PencilLine className="mx-2.5 size-5 shrink-0 text-[var(--c-orange)]" aria-hidden />
              <span className="min-w-0 truncate">{t('planFree', { text: free })}</span>
            </button>
          )}
        </form>
        <ul className="-mx-2 mt-2 max-h-[56dvh] overflow-y-auto">
          {found.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onPick({ recipeId: r.id }, r.servings)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-hover"
                data-testid="plan-choose"
                data-title={r.title}
              >
                <RecipeImage recipe={r} icon={22} className="size-12 shrink-0 rounded-lg" />
                <span className="line-clamp-2 min-w-0 flex-1 text-[15px] font-medium leading-snug">
                  {r.title}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!found.length && !free && (
          <p className="py-6 text-center text-[14px] text-fg-muted">{t('planPickEmpty')}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MealDialog({
  ws,
  meal,
  recipe,
  from,
  actions,
  onClose,
}: {
  ws: string;
  meal: MealDto;
  recipe: RecipeDto | undefined;
  from: string;
  actions: ReturnType<typeof useMealActions>;
  onClose: () => void;
}) {
  const t = useTranslations('recipes');
  const router = useRouter();
  const [day, setDay] = useState(meal.day);
  const [slot, setSlot] = useState(meal.slot);
  const [servings, setServings] = useState(meal.servings ?? recipe?.servings ?? null);
  const changed = day !== meal.day || slot !== meal.slot || servings !== meal.servings;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={meal.title} className="max-w-[420px]" data-testid="plan-meal-dialog">
        <DayAndSlot day={day} slot={slot} from={from} onDay={setDay} onSlot={setSlot} />
        {servings !== null && (
          <div className="mt-4 flex justify-center">
            <Stepper
              value={servings}
              label={recipe?.servingsUnit ?? t('servingsCount', { count: servings })}
              onChange={setServings}
              testId="plan-servings"
            />
          </div>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={cn(ghostButton, 'text-[var(--c-red)]')}
            onClick={() => {
              actions.remove.mutate(meal.id);
              onClose();
            }}
            data-testid="plan-remove"
          >
            <Trash2 />
            {t('planRemove')}
          </button>
          {changed ? (
            <button
              type="button"
              className={cn(primaryButton, 'ml-auto')}
              onClick={() => {
                actions.update.mutate({
                  id: meal.id,
                  day,
                  slot,
                  ...(servings ? { servings } : {}),
                });
                onClose();
              }}
              data-testid="plan-meal-save"
            >
              {t('save')}
            </button>
          ) : (
            meal.recipeId && (
              <button
                type="button"
                className={cn(primaryButton, 'ml-auto')}
                onClick={() =>
                  router.push(
                    `${recipesHref(ws, meal.recipeId!)}${servings ? `?servings=${servings}` : ''}`,
                  )
                }
                data-testid="plan-meal-open"
              >
                <UtensilsCrossed />
                {t('view')}
              </button>
            )
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
