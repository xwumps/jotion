'use client';

import {
  formatQuantity,
  ingredientName,
  NUTRITION_KEYS,
  parseIngredient,
  type RecipeDetailDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  CalendarPlus,
  Check,
  ChefHat,
  Clock,
  ExternalLink,
  Heart,
  History,
  Lock,
  LockOpen,
  MoreHorizontal,
  Pencil,
  ShoppingBasket,
  Star,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiClientError, errorMessage } from '@/lib/api-client';
import { useCookTimers } from '@/lib/cook-timers';
import { groupLines, recipesHref } from '@/lib/recipes';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { ToolPage } from '../tool-page';
import { localDay } from '../use-habits';
import { CookMode, StepText, TimerChip } from './cook-mode';
import { dayLabel, PlanDialog, Stepper } from './plan-dialog';
import { RecipeDialog } from './recipe-dialog';
import { CATEGORY_ICONS, RecipeImage } from './recipe-image';
import { APP, ghostButton, primaryButton } from './recipes-shell';
import { useMinutes } from './recipes-view';
import { CheckCircle, ToShoppingDialog } from './to-shopping-dialog';
import { useRecipe, useRecipeActions } from './use-recipes';

/** Abgehakte Zutaten gelten, bis die Seite neu geladen wird */
const checkedIngredients = new Map<string, Set<number>>();

export function RecipeView({ ws, id, servings }: { ws: string; id: string; servings?: number }) {
  const t = useTranslations('recipes');
  const query = useRecipe(ws, id);
  const recipe = query.data;
  const gone = query.error instanceof ApiClientError && query.error.status === 404;
  return (
    <ToolPage ws={ws} id="recipes" wide sub={recipe?.title ?? ''}>
      <div className="mx-auto w-full max-w-[1040px] px-4 pb-28 pt-2 sm:px-10" style={APP}>
        {query.isError && (
          <div className="py-20 text-center text-[15px] text-fg-muted" data-testid="recipe-gone">
            <p>{gone ? t('gone') : errorMessage(query.error)}</p>
            <Link href={recipesHref(ws)} className="mt-2 inline-block text-accent">
              {t('backToAll')}
            </Link>
          </div>
        )}
        {recipe && <Recipe key={recipe.id} ws={ws} recipe={recipe} initial={servings} />}
      </div>
    </ToolPage>
  );
}

function Recipe({
  ws,
  recipe,
  initial,
}: {
  ws: string;
  recipe: RecipeDetailDto;
  initial?: number;
}) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const router = useRouter();
  const minutes = useMinutes();
  const actions = useRecipeActions(ws);
  const timers = useCookTimers();
  const [open, setOpen] = useState<'cook' | 'edit' | 'plan' | 'shopping' | null>(null);
  // Ohne Angabe im Rezept zählt man ganze Mengen: einfach, doppelt, dreifach
  const base = recipe.servings ?? 1;
  const [wanted, setWanted] = useState(initial && recipe.servings ? initial : base);
  const [seenBase, setSeenBase] = useState(base);
  if (seenBase !== base) {
    setSeenBase(base);
    setWanted(base);
  }
  const factor = wanted / base;
  const label = !recipe.servings
    ? t('batches', { count: wanted })
    : (recipe.servingsUnit ?? t('servingsCount', { count: wanted }));
  const day = localDay();
  const hasSteps = recipe.steps.length > 0;
  const Icon = CATEGORY_ICONS[recipe.category ?? 'main'];
  const sources = useMemo(
    () => [{ id: recipe.id, ingredients: recipe.ingredients, factor }],
    [recipe.id, recipe.ingredients, factor],
  );
  const facts = [
    recipe.totalMinutes && { icon: Clock, text: minutes(recipe.totalMinutes) },
    recipe.prepMinutes &&
      recipe.prepMinutes !== recipe.totalMinutes && {
        icon: ChefHat,
        text: t('prep', { time: minutes(recipe.prepMinutes) }),
      },
    recipe.category && { icon: Icon, text: t(`categories.${recipe.category}`) },
    recipe.average && {
      icon: Star,
      text: t('average', {
        stars: recipe.average.toFixed(1).replace(/\.0$/, ''),
        count: recipe.ratings,
      }),
    },
    recipe.lastCookedOn && {
      icon: History,
      text: t('lastCooked', {
        day: dayLabel(recipe.lastCookedOn, locale, {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        count: recipe.cookedCount,
      }),
    },
    recipe.private && { icon: Lock, text: t('onlyMe') },
  ].filter((f) => !!f);

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-border">
        <RecipeImage
          recipe={recipe}
          icon={110}
          className={cn(
            'w-full',
            recipe.image ? 'aspect-[4/3] sm:aspect-[21/9]' : 'h-[150px] sm:h-[200px]',
          )}
        />
      </div>
      <h1
        className="mt-6 text-balance text-[28px] font-bold leading-[1.15] tracking-[-0.015em] [overflow-wrap:anywhere] sm:text-[38px]"
        data-testid="recipe-title"
      >
        {recipe.title}
      </h1>
      {recipe.description && (
        <p className="mt-2 max-w-[70ch] text-[16px] leading-relaxed text-fg-muted">
          {recipe.description}
        </p>
      )}
      {facts.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-fg-muted">
          {facts.map((f) => (
            <li key={f.text} className="flex items-center gap-1.5">
              <f.icon className="size-4 shrink-0 text-[var(--app)]" aria-hidden />
              {f.text}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {hasSteps && (
          <button
            type="button"
            onClick={() => setOpen('cook')}
            className={cn(primaryButton, 'max-sm:w-full')}
            data-testid="recipe-cook"
          >
            <ChefHat />
            {t('cook')}
          </button>
        )}
        {recipe.ingredients.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen('shopping')}
            className={cn(ghostButton, 'max-sm:flex-1')}
            data-testid="recipe-to-shopping"
          >
            <ShoppingBasket />
            {t('buy')}
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen('plan')}
          className={cn(ghostButton, 'max-sm:flex-1')}
          data-testid="recipe-plan"
        >
          <CalendarPlus />
          {t('plan')}
        </button>
        <IconButton
          className="size-9 touch:size-11"
          aria-label={t(recipe.favorite ? 'unfavorite' : 'favorite')}
          title={t(recipe.favorite ? 'unfavorite' : 'favorite')}
          aria-pressed={recipe.favorite}
          onClick={() => actions.mark.mutate({ id: recipe.id, favorite: !recipe.favorite })}
          data-testid="recipe-favorite"
        >
          <Heart className={cn(recipe.favorite && 'fill-current text-[var(--c-red)]')} />
        </IconButton>
        <Menu>
          <MenuTrigger asChild>
            <IconButton
              className="size-9 touch:size-11"
              aria-label={t('menu')}
              data-testid="recipe-menu"
            >
              <MoreHorizontal />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem icon={Pencil} onSelect={() => setOpen('edit')} data-testid="recipe-edit">
              {t('edit')}
            </MenuItem>
            {recipe.mine && (
              <MenuItem
                icon={recipe.private ? LockOpen : Lock}
                onSelect={() => actions.update.mutate({ id: recipe.id, private: !recipe.private })}
                data-testid="recipe-toggle-private"
              >
                {t(recipe.private ? 'shareAll' : 'onlyMe')}
              </MenuItem>
            )}
            <MenuSeparator />
            <MenuItem
              icon={Trash2}
              destructive
              onSelect={() =>
                window.confirm(t('removeConfirm', { title: recipe.title })) &&
                actions.remove.mutate(recipe.id, {
                  onSuccess: () => router.push(recipesHref(ws)),
                })
              }
              data-testid="recipe-remove"
            >
              {t('remove')}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>

      {timers.length > 0 && (
        <div className="mt-5 flex gap-2 overflow-x-auto">
          {timers.map((x) => (
            <TimerChip key={x.id} timer={x} />
          ))}
        </div>
      )}

      <div className="mt-9 grid gap-10 md:grid-cols-[minmax(260px,5fr)_8fr]">
        <section className="md:sticky md:top-4 md:max-h-[calc(100dvh-32px)] md:self-start md:overflow-y-auto">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[20px] font-bold">{t('ingredients')}</h2>
            {recipe.ingredients.length > 0 && (
              <Stepper value={wanted} label={label} onChange={setWanted} testId="recipe-servings" />
            )}
          </div>
          <Ingredients recipe={recipe} factor={factor} />
        </section>
        <section>
          <h2 className="mb-3 text-[20px] font-bold">{t('steps')}</h2>
          {!hasSteps && <p className="text-[15px] text-fg-muted">{t('noSteps')}</p>}
          <Steps recipe={recipe} />
          {recipe.sourceUrl && (
            <a
              href={recipe.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="mt-6 inline-flex max-w-full items-center gap-1.5 text-[14px] text-fg-muted hover:text-fg"
            >
              <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{t('source', { name: recipe.sourceName ?? '' })}</span>
            </a>
          )}
        </section>
      </div>

      {recipe.nutrition && (
        <section className="mt-12">
          <h2 className="mb-3 text-[20px] font-bold">
            {t('nutrition')}{' '}
            <span className="text-[14px] font-normal text-fg-muted">{t('perServing')}</span>
          </h2>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {NUTRITION_KEYS.filter((k) => recipe.nutrition?.[k]).map((k) => (
              <div
                key={k}
                className={cn(
                  'flex flex-col-reverse rounded-xl border border-border bg-bg-elevated px-3 py-2.5',
                  k === 'calories' &&
                    'border-transparent bg-[color-mix(in_srgb,var(--app)_14%,var(--bg-elevated))]',
                )}
              >
                <dt className="text-[12px] text-fg-muted">{t(`nutritionKeys.${k}`)}</dt>
                <dd className="text-[17px] font-bold tabular-nums">{recipe.nutrition![k]}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <div className="mt-12 grid gap-8 border-t border-border pt-8 md:grid-cols-[minmax(260px,5fr)_8fr] md:gap-10">
        <section>
          <h2 className="mb-1 text-[16px] font-semibold">{t('rating')}</h2>
          <div className="-ml-1 flex" role="group" aria-label={t('rating')}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={t('stars', { count: n })}
                aria-pressed={recipe.rating === n}
                onClick={() =>
                  actions.mark.mutate({ id: recipe.id, rating: recipe.rating === n ? null : n })
                }
                className="p-1 transition-transform active:scale-90 touch:p-1.5"
                data-testid={`recipe-star-${n}`}
              >
                <Star
                  className={cn(
                    'size-7',
                    (recipe.rating ?? 0) >= n
                      ? 'fill-current text-[var(--app)]'
                      : 'text-fg-subtle opacity-60',
                  )}
                  strokeWidth={1.6}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={recipe.lastCookedOn === day || actions.cooked.isPending}
            onClick={() => actions.cooked.mutate({ id: recipe.id, day })}
            className={cn(ghostButton, 'mt-4')}
            data-testid="recipe-cooked"
          >
            <Check />
            {t(recipe.lastCookedOn === day ? 'cookedDone' : 'cookedToday')}
          </button>
          {recipe.tags.length > 0 && (
            <p className="mt-5 flex flex-wrap gap-1.5">
              {recipe.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-active px-2.5 py-1 text-[13px] text-fg-muted"
                >
                  {tag}
                </span>
              ))}
            </p>
          )}
          {recipe.createdBy && !recipe.mine && (
            <p className="mt-4 flex items-center gap-1.5 text-[13px] text-fg-subtle">
              <UserRound className="size-3.5" aria-hidden />
              {t('createdBy', { name: recipe.createdBy })}
            </p>
          )}
        </section>
        <Note recipe={recipe} onSave={(note) => actions.update.mutate({ id: recipe.id, note })} />
      </div>

      {open === 'cook' && (
        <CookMode
          recipe={recipe}
          factor={factor}
          servingsText={`${wanted} ${label}`}
          actions={actions}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'edit' && (
        <RecipeDialog ws={ws} target={{ recipe }} onClose={() => setOpen(null)} />
      )}
      {open === 'plan' && (
        <PlanDialog
          ws={ws}
          recipe={recipe}
          servings={recipe.servings ? wanted : undefined}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'shopping' && (
        <ToShoppingDialog ws={ws} sources={sources} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

function Ingredients({ recipe, factor }: { recipe: RecipeDetailDto; factor: number }) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const [checked, setChecked] = useState(() => checkedIngredients.get(recipe.id) ?? new Set());
  if (!recipe.ingredients.length)
    return <p className="text-[15px] text-fg-muted">{t('noIngredients')}</p>;
  const toggle = (i: number) => {
    const next = new Set(checked);
    if (!next.delete(i)) next.add(i);
    checkedIngredients.set(recipe.id, next as Set<number>);
    setChecked(next);
  };
  return groupLines(recipe.ingredients).map((g, n) => (
    <div key={n} className="mb-4">
      {g.title && <h3 className="mb-1 mt-4 text-[15px] font-semibold">{g.title}</h3>}
      <ul className="divide-y divide-border">
        {g.lines.map(({ text, index }) => {
          const i = parseIngredient(text);
          const on = checked.has(index);
          return (
            <li key={index}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(index)}
                className="flex w-full items-start gap-3 py-2.5 text-left text-[16px] leading-snug"
                data-testid="ingredient"
              >
                <CheckCircle on={on} />
                <span className={cn('min-w-0 flex-1', on && 'text-fg-subtle line-through')}>
                  {i.amount !== null && (
                    <b className="tabular-nums">{formatQuantity(i, locale, factor)} </b>
                  )}
                  {ingredientName(i, factor)}
                  {i.note && <span className="text-fg-muted">, {i.note}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  ));
}

function Steps({ recipe }: { recipe: RecipeDetailDto }) {
  let number = 0;
  return groupLines(recipe.steps).map((g, n) => (
    <div key={n} className="mb-6">
      {g.title && <h3 className="mb-3 text-[16px] font-semibold">{g.title}</h3>}
      <ol className="flex flex-col gap-5">
        {g.lines.map(({ text, index }) => {
          number++;
          return (
            <li key={index} className="flex gap-4" data-testid="step">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--app)_18%,transparent)] text-[15px] font-bold tabular-nums">
                {number}
              </span>
              <p className="min-w-0 flex-1 pt-0.5 text-[17px] leading-relaxed [overflow-wrap:anywhere]">
                <StepText text={text} recipeId={recipe.id} step={number} />
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  ));
}

/** Gemeinsame Notiz; speichert nach einer kurzen Pause und beim Verlassen */
function Note({ recipe, onSave }: { recipe: RecipeDetailDto; onSave: (note: string) => void }) {
  const t = useTranslations('recipes');
  const [value, setValue] = useState(recipe.note);
  const [server, setServer] = useState(recipe.note);
  // Änderung von jemand anderem übernehmen, solange hier nichts Eigenes steht
  if (server !== recipe.note) {
    if (value === server) setValue(recipe.note);
    setServer(recipe.note);
  }
  const latest = useRef({ value, saved: recipe.note, onSave });
  useEffect(() => {
    latest.current = { value, saved: recipe.note, onSave };
  });
  useEffect(() => {
    const flush = () => {
      const { value, saved, onSave } = latest.current;
      if (value !== saved) onSave(value);
    };
    const id = setTimeout(flush, 900);
    return () => clearTimeout(id);
  }, [value]);
  useEffect(
    () => () => {
      const { value, saved, onSave } = latest.current;
      if (value !== saved) onSave(value);
    },
    [],
  );
  return (
    <section>
      <label className="block">
        <span className="mb-2 block text-[16px] font-semibold">{t('note')}</span>
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={5}
          maxLength={10_000}
          placeholder={t('notePlaceholder')}
          className={cn(inputClass, 'h-auto resize-y py-2 text-[15px] touch:text-[16px]')}
          data-testid="recipe-note"
        />
      </label>
    </section>
  );
}
