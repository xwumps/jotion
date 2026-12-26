import {
  headingText,
  ingredientKey,
  isHeading,
  matchesIngredient,
  parseIngredient,
  type MealSlot,
  type RecipeCategory,
  type RecipeDto,
} from '@jotion/shared';
import { toolHref } from './tools';

export const recipesHref = (ws: string, sub?: string) =>
  `${toolHref(ws, 'recipes')}${sub ? `/${sub}` : ''}`;

export const RECIPE_SORTS = ['new', 'title', 'time', 'rating', 'forgotten'] as const;
export type RecipeSort = (typeof RECIPE_SORTS)[number];
export interface RecipeFilter {
  text: string;
  category: RecipeCategory | null;
  tag: string | null;
  favorite: boolean;
  sort: RecipeSort;
}
export const NO_RECIPE_FILTER: RecipeFilter = {
  text: '',
  category: null,
  tag: null,
  favorite: false,
  sort: 'new',
};

/** Namen der Zutaten ohne Mengen und Überschriften */
export const ingredientNames = (r: Pick<RecipeDto, 'ingredients'>): string[] =>
  r.ingredients.filter((l) => !isHeading(l)).map((l) => parseIngredient(l).name);

const compare: Record<RecipeSort, (a: RecipeDto, b: RecipeDto) => number> = {
  // So kommt es vom Server
  new: () => 0,
  title: (a, b) => a.title.localeCompare(b.title),
  time: (a, b) => (a.totalMinutes ?? Infinity) - (b.totalMinutes ?? Infinity) || 0,
  rating: (a, b) => (b.average ?? 0) - (a.average ?? 0),
  // Noch nie Gekochtes zuerst, dann das am längsten Vergessene
  forgotten: (a, b) => (a.lastCookedOn ?? '').localeCompare(b.lastCookedOn ?? ''),
};

/** Suche in Titel, Schlagworten und Zutaten; jedes Wort muss vorkommen */
export function filterRecipes(recipes: RecipeDto[], f: RecipeFilter): RecipeDto[] {
  const words = f.text
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  return recipes
    .filter((r) => {
      if (f.category && r.category !== f.category) return false;
      if (f.favorite && !r.favorite) return false;
      if (f.tag && !r.tags.some((t) => t.toLowerCase() === f.tag!.toLowerCase())) return false;
      if (!words.length) return true;
      const hay = [r.title, r.description, r.sourceName, ...r.tags].join(' ').toLowerCase();
      return words.every(
        (w) => hay.includes(w) || ingredientNames(r).some((n) => matchesIngredient(w, n)),
      );
    })
    .sort(compare[f.sort]);
}

/** Hat jeder im Haus; fehlt nie und zählt bei "Was ist da?" nicht mit */
const ALWAYS = new Set(
  [
    'Salz',
    'Pfeffer',
    'Wasser',
    'Salz und Pfeffer',
    'salt',
    'pepper',
    'water',
    'salt and pepper',
  ].map(ingredientKey),
);
export interface PantryMatch {
  recipe: RecipeDto;
  have: number;
  total: number;
  missing: string[];
}
/** Was lässt sich mit dem Vorhandenen kochen? Am wenigsten Fehlendes zuerst */
export function pantryMatches(recipes: RecipeDto[], have: string[]): PantryMatch[] {
  return recipes
    .map((recipe) => {
      const names = ingredientNames(recipe).filter((n) => !ALWAYS.has(ingredientKey(n)));
      const missing = names.filter((n) => !have.some((h) => matchesIngredient(h, n)));
      return { recipe, have: names.length - missing.length, total: names.length, missing };
    })
    .filter((m) => m.have > 0)
    .sort((a, b) => b.have - a.have || a.missing.length - b.missing.length);
}

/** Zutaten, die in den meisten Rezepten vorkommen, als Vorschläge */
export function commonIngredients(recipes: RecipeDto[], limit = 16): string[] {
  const count = new Map<string, { name: string; n: number }>();
  for (const r of recipes)
    for (const name of new Set(ingredientNames(r))) {
      const key = ingredientKey(name);
      if (ALWAYS.has(key) || name.length > 24) continue;
      const known = count.get(key);
      if (known) known.n++;
      else count.set(key, { name: name.replace(/\(\p{L}{1,3}\)$/u, ''), n: 1 });
    }
  return [...count.values()]
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((x) => x.name);
}

export function recipeTags(recipes: RecipeDto[]): string[] {
  const count = new Map<string, { tag: string; n: number }>();
  for (const tag of recipes.flatMap((r) => r.tags)) {
    const known = count.get(tag.toLowerCase());
    if (known) known.n++;
    else count.set(tag.toLowerCase(), { tag, n: 1 });
  }
  return [...count.values()]
    .sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag))
    .map((x) => x.tag);
}

export interface Group {
  title: string | null;
  lines: { text: string; index: number }[];
}
/** Zeilen unter ihren Überschriften; index ist die Stelle in der ganzen Liste */
export function groupLines(lines: string[]): Group[] {
  const groups: Group[] = [];
  lines.forEach((text, index) => {
    if (isHeading(text)) groups.push({ title: headingText(text), lines: [] });
    else {
      if (!groups.length) groups.push({ title: null, lines: [] });
      groups.at(-1)!.lines.push({ text, index });
    }
  });
  return groups.filter((g) => g.lines.length);
}

/** Zutaten, die in einem Schritt vorkommen, für den Kochmodus */
export function stepIngredients(step: string, ingredients: string[]): string[] {
  const words = step.match(/\p{L}{2,}/gu) ?? [];
  const seen = new Set(words.map((w) => ingredientKey(w)));
  const keys = ingredients.map((line) =>
    isHeading(line) ? [] : ingredientKey(parseIngredient(line).name).split(' '),
  );
  const exact = new Set(keys.flat());
  // "Hackfleisch" meint das Rinderhackfleisch, "Zucker" aber nicht den Puderzucker, wenn beides da ist
  const short = [...seen].filter((w) => w.length >= 5 && !exact.has(w));
  return ingredients.filter((_, i) =>
    keys[i]!.some((k) => k.length > 1 && (seen.has(k) || short.some((w) => k.endsWith(w)))),
  );
}

/** Idee des Tages: bleibt den Tag über gleich, vor Kurzem Gekochtes ist nicht dabei */
export function ideaOfTheDay(recipes: RecipeDto[], day: string): RecipeDto | null {
  const main = recipes.filter((r) => !r.category || ['main', 'soup', 'salad'].includes(r.category));
  const pool = main.length ? main : recipes;
  const rested = [...pool]
    .sort(compare.forgotten)
    .slice(0, Math.max(1, Math.ceil(pool.length / 2)));
  const seed = Math.floor(Date.parse(day) / 86_400_000);
  return rested.length ? rested[seed % rested.length]! : null;
}

/** Nächste Mahlzeit nach der Uhrzeit */
export const slotNow = (hour: number): MealSlot =>
  hour < 10 ? 'breakfast' : hour < 14 ? 'lunch' : 'dinner';
