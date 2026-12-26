'use client';

import { RECIPE_CATEGORIES, type RecipeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  CalendarPlus,
  ChefHat,
  Clock,
  ClipboardPaste,
  Heart,
  Link2,
  Lock,
  PencilLine,
  Plus,
  Refrigerator,
  Search,
  Star,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { errorMessage } from '@/lib/api-client';
import { looksLikeUrl } from '@/lib/library';
import {
  commonIngredients,
  filterRecipes,
  ideaOfTheDay,
  NO_RECIPE_FILTER,
  pantryMatches,
  RECIPE_SORTS,
  recipesHref,
  recipeTags,
  slotNow,
  type RecipeFilter,
  type RecipeSort,
} from '@/lib/recipes';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../ui/menu';
import { PendingIcon } from '../../ui/pending';
import { Select } from '../../ui/select';
import { localDay } from '../use-habits';
import { PlanDialog } from './plan-dialog';
import { RecipeDialog, type RecipeTarget } from './recipe-dialog';
import { CATEGORY_ICONS, RecipeImage } from './recipe-image';
import { ghostButton, pill, primaryButton, RecipesShell } from './recipes-shell';
import { useMeals, useRecipeActions, useRecipes } from './use-recipes';

type Actions = ReturnType<typeof useRecipeActions>;
const PAGE = 24;
/** Filter und Vorrat überleben den Weg in ein Rezept und zurück */
let remembered: { filter: RecipeFilter; pantry: string[] | null } = {
  filter: NO_RECIPE_FILTER,
  pantry: null,
};

export function RecipesView({ ws }: { ws: string }) {
  const t = useTranslations('recipes');
  const query = useRecipes(ws);
  const actions = useRecipeActions(ws);
  const [dialog, setDialog] = useState<RecipeTarget | null>(null);
  const [filter, setFilter] = useState(remembered.filter);
  const [pantry, setPantry] = useState(remembered.pantry);
  const [shownCount, setShownCount] = useState(PAGE);
  useEffect(() => {
    remembered = { filter, pantry };
    setShownCount(PAGE);
  }, [filter, pantry]);

  // Link irgendwo auf der Seite einfügen genügt
  const { mutate } = actions.load;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return;
      const url = e.clipboardData?.getData('text/plain').trim() ?? '';
      if (!/^https?:\/\//i.test(url) || !looksLikeUrl(url)) return;
      e.preventDefault();
      mutate({ url });
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [mutate]);

  const recipes = useMemo(() => query.data ?? [], [query.data]);
  const tags = useMemo(() => recipeTags(recipes), [recipes]);
  const matches = useMemo(
    () => (pantry?.length ? pantryMatches(filterRecipes(recipes, filter), pantry) : null),
    [recipes, filter, pantry],
  );
  const shown = useMemo(
    () => matches?.map((m) => m.recipe) ?? filterRecipes(recipes, filter),
    [matches, recipes, filter],
  );
  const patch = (p: Partial<RecipeFilter>) => setFilter((f) => ({ ...f, ...p }));
  const used = new Set(recipes.map((r) => r.category));
  const filtered = !!(filter.text || filter.category || filter.tag || filter.favorite || pantry);

  return (
    <RecipesShell ws={ws} tab="recipes">
      <AddBar
        busy={actions.load.isPending}
        onLink={(url, done) => actions.load.mutate({ url }, { onSuccess: done })}
        onNew={setDialog}
      />
      {query.isError && (
        <p className="mt-6 text-[14px] text-fg-muted">{errorMessage(query.error)}</p>
      )}
      {!query.data && !query.isError && <Skeleton />}
      {query.data && !recipes.length && <Empty onNew={setDialog} />}
      {recipes.length > 0 && (
        <>
          {!filtered && <Today ws={ws} recipes={recipes} />}
          <div className="mb-5 mt-7 flex flex-col gap-3">
            <div className="flex items-center gap-1.5">
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-bg-elevated px-3 focus-within:border-accent touch:h-11">
                <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                <input
                  type="search"
                  value={filter.text}
                  onChange={(e) => patch({ text: e.target.value })}
                  placeholder={t('search')}
                  aria-label={t('search')}
                  className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-subtle touch:text-[16px]"
                  data-testid="recipes-search"
                />
              </label>
              <button
                type="button"
                aria-pressed={pantry !== null}
                onClick={() => setPantry(pantry ? null : [])}
                className={cn(
                  ghostButton,
                  'h-10',
                  pantry && 'border-transparent bg-[color-mix(in_srgb,var(--app)_20%,transparent)]',
                )}
                data-testid="recipes-pantry"
              >
                <Refrigerator />
                <span className="max-sm:sr-only">{t('pantry')}</span>
              </button>
              <IconButton
                className="size-10 shrink-0"
                aria-label={t('favorites')}
                title={t('favorites')}
                aria-pressed={filter.favorite}
                onClick={() => patch({ favorite: !filter.favorite })}
                data-testid="recipes-favorites"
              >
                <Heart className={cn(filter.favorite && 'fill-current text-[var(--c-red)]')} />
              </IconButton>
            </div>
            {pantry && (
              <Pantry have={pantry} suggestions={commonIngredients(recipes)} onChange={setPantry} />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <div className="-mx-4 flex min-w-0 gap-1.5 overflow-x-auto px-4 max-sm:w-[calc(100%+2rem)] sm:mx-0 sm:flex-1 sm:flex-wrap sm:px-0">
                <button
                  type="button"
                  aria-pressed={!filter.category}
                  onClick={() => patch({ category: null })}
                  className={pill(!filter.category)}
                >
                  {t('all')}
                </button>
                {RECIPE_CATEGORIES.filter((c) => used.has(c)).map((c) => {
                  const Icon = CATEGORY_ICONS[c];
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={filter.category === c}
                      onClick={() => patch({ category: filter.category === c ? null : c })}
                      className={pill(filter.category === c)}
                      data-testid={`recipes-category-${c}`}
                    >
                      <Icon />
                      {t(`categories.${c}`)}
                    </button>
                  );
                })}
              </div>
              {tags.length > 0 && (
                <Select
                  value={filter.tag ?? ''}
                  onChange={(e) => patch({ tag: e.target.value || null })}
                  aria-label={t('tags')}
                  className="h-8 max-w-[150px] rounded-lg border border-border bg-transparent px-2 text-[13px] text-fg-muted touch:h-10"
                  data-testid="recipes-tag"
                >
                  <option value="">{t('allTags')}</option>
                  {tags.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </Select>
              )}
              {!matches && (
                <Select
                  value={filter.sort}
                  onChange={(e) => patch({ sort: e.target.value as RecipeSort })}
                  aria-label={t('sort')}
                  className="h-8 max-w-[170px] rounded-lg border border-border bg-transparent px-2 text-[13px] text-fg-muted touch:h-10"
                  data-testid="recipes-sort"
                >
                  {RECIPE_SORTS.map((s) => (
                    <option key={s} value={s}>
                      {t(`sorts.${s}`)}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </div>
          {!shown.length ? (
            <div className="py-14 text-center text-[14px] text-fg-muted">
              <p>{t(matches ? 'pantryNone' : 'noMatch')}</p>
              <button
                type="button"
                onClick={() => {
                  setFilter(NO_RECIPE_FILTER);
                  setPantry(null);
                }}
                className="mt-2 rounded-md px-2 py-1 font-medium text-accent hover:bg-hover"
              >
                {t('reset')}
              </button>
            </div>
          ) : (
            <ul
              className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8 md:grid-cols-3"
              data-testid="recipes-grid"
            >
              {shown.slice(0, shownCount).map((r) => {
                const m = matches?.find((x) => x.recipe === r);
                return (
                  <li
                    key={r.id}
                    className="group relative min-w-0"
                    data-testid="recipe-card"
                    data-title={r.title}
                  >
                    <RecipeCard ws={ws} recipe={r}>
                      {m && (
                        <span className="mt-1.5 block text-[12px] leading-snug">
                          <span className="font-medium text-[var(--app)]">
                            {t('pantryHave', { have: m.have, total: m.total })}
                          </span>
                          {m.missing.length > 0 && (
                            <span className="line-clamp-1 text-fg-muted">
                              {t('pantryMissing', { names: m.missing.join(', ') })}
                            </span>
                          )}
                        </span>
                      )}
                    </RecipeCard>
                    <Favorite recipe={r} actions={actions} />
                  </li>
                );
              })}
            </ul>
          )}
          {shown.length > shownCount && (
            <button
              type="button"
              onClick={() => setShownCount((n) => n + PAGE * 2)}
              className={cn(ghostButton, 'mx-auto mt-8')}
            >
              {t('more', { count: shown.length - shownCount })}
            </button>
          )}
        </>
      )}
      {dialog && <RecipeDialog ws={ws} target={dialog} onClose={() => setDialog(null)} />}
    </RecipesShell>
  );
}

/** Ein Feld für alles: Adresse holt das Rezept, alles andere wird Titel eines neuen */
function AddBar({
  busy,
  onLink,
  onNew,
}: {
  busy: boolean;
  onLink: (url: string, done: () => void) => void;
  onNew: (target: RecipeTarget) => void;
}) {
  const t = useTranslations('recipes');
  const [value, setValue] = useState('');
  const submit = () => {
    const text = value.trim();
    if (!text || busy) return;
    if (looksLikeUrl(text)) return onLink(text, () => setValue(''));
    onNew({ title: text });
    setValue('');
  };
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex items-center gap-1.5 rounded-xl border border-border bg-bg-elevated p-1.5 shadow-[var(--input-shadow)] transition-colors focus-within:border-[color-mix(in_srgb,var(--app)_60%,var(--border))]"
    >
      <span className="ml-1.5 shrink-0 text-[var(--app)]">
        <PendingIcon busy={busy} icon={Link2} className="size-4.5" />
      </span>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={2048}
        placeholder={t('add')}
        aria-label={t('add')}
        aria-busy={busy}
        autoComplete="off"
        className="h-9 min-w-0 flex-1 bg-transparent px-1 text-[15px] outline-none placeholder:text-fg-subtle touch:text-[16px]"
        data-testid="recipes-add"
      />
      {value.trim() ? (
        <button
          type="submit"
          disabled={busy}
          className={primaryButton}
          data-testid="recipes-add-save"
        >
          {t(looksLikeUrl(value) ? 'import' : 'create')}
        </button>
      ) : (
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[14px] font-medium text-fg-muted hover:bg-hover touch:h-11"
              data-testid="recipes-new"
            >
              <Plus className="size-4" />
              <span className="max-sm:sr-only">{t('new')}</span>
            </button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem icon={PencilLine} onSelect={() => onNew({})} data-testid="recipes-new-manual">
              {t('manual')}
            </MenuItem>
            <MenuItem
              icon={ClipboardPaste}
              onSelect={() => onNew({ paste: true })}
              data-testid="recipes-new-paste"
            >
              {t('pasteTitle')}
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
    </form>
  );
}

function Empty({ onNew }: { onNew: (target: RecipeTarget) => void }) {
  const t = useTranslations('recipes');
  return (
    <div className="flex flex-col items-center py-14 text-center" data-testid="recipes-empty">
      <div className="mb-8 flex items-end gap-3" aria-hidden>
        {(['soup', 'main', 'baking'] as const).map((c, i) => (
          <RecipeImage
            key={c}
            recipe={{ title: ['b', 'c', 'e'][i]!, image: null, category: c }}
            icon={i === 1 ? 52 : 40}
            className={cn(
              'rounded-2xl shadow-popover',
              ['size-[96px] -rotate-6', 'mb-3 size-[124px]', 'size-[96px] rotate-6'][i],
            )}
          />
        ))}
      </div>
      <h2 className="text-balance text-[20px] font-semibold">{t('emptyTitle')}</h2>
      <p className="mt-2 max-w-[460px] text-balance text-[15px] text-fg-muted">{t('empty')}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" className={primaryButton} onClick={() => onNew({})}>
          <Plus />
          {t('manual')}
        </button>
        <button type="button" className={ghostButton} onClick={() => onNew({ paste: true })}>
          <ClipboardPaste />
          {t('pasteTitle')}
        </button>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mt-6 animate-pulse" aria-hidden>
      <div className="h-[220px] rounded-2xl bg-hover" />
      <div className="mt-10 grid grid-cols-2 gap-5 md:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="aspect-[4/3] rounded-2xl bg-hover" />
        ))}
      </div>
    </div>
  );
}

/** Großes Bild oben: was heute auf dem Plan steht, sonst eine Idee */
function Today({ ws, recipes }: { ws: string; recipes: RecipeDto[] }) {
  const t = useTranslations('recipes');
  const [planning, setPlanning] = useState(false);
  const day = localDay();
  const meals = useMeals(ws, day, day);
  if (!meals.data) return <div className="mt-5 h-[220px] rounded-2xl bg-hover sm:h-[280px]" />;
  const next = slotNow(new Date().getHours());
  const planned = meals.data.filter((m) => m.recipeId);
  const meal = planned.find((m) => m.slot === next) ?? planned.at(-1);
  const recipe = recipes.find((r) => r.id === meal?.recipeId) ?? ideaOfTheDay(recipes, day);
  if (!recipe) return null;
  const href = `${recipesHref(ws, recipe.id)}${meal?.servings ? `?servings=${meal.servings}` : ''}`;
  return (
    <section
      className="group relative mt-5 h-[230px] overflow-hidden rounded-2xl sm:h-[290px]"
      data-testid="recipes-today"
    >
      <RecipeImage
        recipe={recipe}
        icon={120}
        className="absolute inset-0 size-full transition-transform duration-700 motion-safe:group-hover:scale-[1.02]"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
      <Link href={href} className="absolute inset-0" aria-label={recipe.title} tabIndex={-1} />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end gap-x-4 gap-y-3 p-4 text-white sm:p-6">
        <div className="min-w-0 flex-1 basis-[240px]">
          <p className="text-[13px] font-medium text-white/85">
            {meal ? t('todayPlanned', { slot: t(`slots.${meal.slot}`) }) : t('todayIdea')}
          </p>
          <p className="mt-0.5 line-clamp-2 text-balance text-[24px] font-bold leading-tight sm:text-[32px]">
            {recipe.title}
          </p>
        </div>
        <div className="pointer-events-auto flex gap-2">
          <Link
            href={href}
            className="flex h-10 items-center gap-1.5 rounded-lg bg-white px-3.5 text-[14px] font-semibold text-black hover:bg-white/90 touch:h-11"
          >
            <ChefHat className="size-4" />
            {t('view')}
          </Link>
          {!meal && (
            <button
              type="button"
              onClick={() => setPlanning(true)}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-white/20 px-3.5 text-[14px] font-medium backdrop-blur hover:bg-white/30 touch:h-11"
              data-testid="recipes-today-plan"
            >
              <CalendarPlus className="size-4" />
              {t('plan')}
            </button>
          )}
        </div>
      </div>
      {planning && <PlanDialog ws={ws} recipe={recipe} onClose={() => setPlanning(false)} />}
    </section>
  );
}

function Pantry({
  have,
  suggestions,
  onChange,
}: {
  have: string[];
  suggestions: string[];
  onChange: (have: string[]) => void;
}) {
  const t = useTranslations('recipes');
  const [value, setValue] = useState('');
  const add = (raw: string) => {
    const names = raw
      .split(',')
      .map((n) => n.trim())
      .filter((n) => n && !have.some((h) => h.toLowerCase() === n.toLowerCase()));
    if (names.length) onChange([...have, ...names]);
    setValue('');
  };
  const chip =
    'flex h-8 items-center gap-1 rounded-full px-3 text-[13px] transition-colors touch:h-10';
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        add(value);
      }}
      className="jt-app-card p-4"
    >
      <p className="mb-2.5 text-[14px] font-medium">{t('pantryQuestion')}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {have.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => onChange(have.filter((h) => h !== name))}
            className={cn(chip, 'bg-[var(--app)] font-medium text-white')}
            aria-label={t('pantryRemove', { name })}
            data-testid="pantry-chip"
          >
            {name}
            <X className="size-3.5" />
          </button>
        ))}
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => value.trim() && add(value)}
          placeholder={t('pantryAdd')}
          aria-label={t('pantryAdd')}
          maxLength={200}
          enterKeyHint="done"
          className="h-8 min-w-[150px] flex-1 rounded-full border border-border bg-bg px-3 text-[14px] outline-none focus:border-accent touch:h-10 touch:text-[16px]"
          data-testid="pantry-input"
        />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {suggestions
          .filter((s) => !have.includes(s))
          .map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => add(name)}
              className={cn(chip, 'border border-border bg-bg text-fg-muted hover:bg-hover')}
              data-testid="pantry-suggestion"
            >
              <Plus className="size-3" />
              {name}
            </button>
          ))}
      </div>
    </form>
  );
}

function Favorite({ recipe, actions }: { recipe: RecipeDto; actions: Actions }) {
  const t = useTranslations('recipes');
  const label = t(recipe.favorite ? 'unfavorite' : 'favorite');
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={recipe.favorite}
      onClick={() => actions.mark.mutate({ id: recipe.id, favorite: !recipe.favorite })}
      className={cn(
        'absolute right-2 top-2 flex size-9 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition active:scale-90',
        !recipe.favorite &&
          'opacity-0 focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100',
      )}
      data-testid="recipe-card-favorite"
    >
      <Heart className={cn('size-4.5', recipe.favorite && 'fill-current')} />
    </button>
  );
}

export function useMinutes() {
  const t = useTranslations('recipes');
  return (n: number) =>
    n < 60
      ? t('minutes', { minutes: n })
      : n % 60
        ? t('hoursMinutes', { hours: Math.floor(n / 60), minutes: n % 60 })
        : t('hours', { hours: n / 60 });
}

function RecipeCard({
  ws,
  recipe,
  children,
}: {
  ws: string;
  recipe: RecipeDto;
  children?: ReactNode;
}) {
  const t = useTranslations('recipes');
  const minutes = useMinutes();
  return (
    <Link
      href={recipesHref(ws, recipe.id)}
      className="block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-accent"
      data-testid="recipe-open"
    >
      <span className="block overflow-hidden rounded-2xl border border-border transition-shadow duration-300 group-hover:shadow-[0_16px_34px_-20px_color-mix(in_srgb,var(--app)_80%,transparent)]">
        <RecipeImage
          recipe={recipe}
          className="aspect-[4/3] w-full transition-transform duration-500 motion-safe:group-hover:scale-[1.04]"
        />
      </span>
      <span className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere] sm:text-[16px]">
        {recipe.title}
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-fg-muted">
        {recipe.totalMinutes && (
          <span className="flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden />
            {minutes(recipe.totalMinutes)}
          </span>
        )}
        {recipe.average && (
          <span
            className="flex items-center gap-1"
            role="img"
            aria-label={t('stars', { count: Math.round(recipe.average * 10) / 10 })}
          >
            <Star className="size-3.5 fill-current text-[var(--app)]" aria-hidden />
            {recipe.average.toFixed(1).replace(/\.0$/, '')}
          </span>
        )}
        {recipe.category && !recipe.totalMinutes && !recipe.average && (
          <span>{t(`categories.${recipe.category}`)}</span>
        )}
        {recipe.private && <Lock className="size-3.5" aria-label={t('onlyMe')} />}
      </span>
      {children}
    </Link>
  );
}
