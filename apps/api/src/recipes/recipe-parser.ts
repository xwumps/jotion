import {
  durationMinutes,
  parseServings,
  splitSteps,
  type Nutrition,
  type RecipeCategory,
} from '@jotion/shared';
import { decodeEntities } from '../content/og-parser';
import { isEl, parseHtml, walk, webUrl, type El } from '../library/article';

/**
 * Liest ein Rezept aus dem HTML einer Seite: schema.org/Recipe als JSON-LD, sonst als Mikrodaten.
 * Mikrodaten werden erst in dieselbe Form gebracht wie JSON-LD. Alles Fremde wird zu reinem Text,
 * HTML bleibt nie übrig.
 */
export interface ImportedRecipe {
  title: string;
  description: string | null;
  image: string | null;
  author: string | null;
  category: RecipeCategory | null;
  tags: string[];
  servings: number | null;
  servingsUnit: string | null;
  prepMinutes: number | null;
  totalMinutes: number | null;
  ingredients: string[];
  steps: string[];
  nutrition: Nutrition | null;
}

type Json = null | boolean | number | string | Json[] | Obj;
interface Obj {
  [key: string]: Json | undefined;
}
const isObj = (v: Json | undefined): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: Json | undefined): Json[] =>
  Array.isArray(v) ? v : v === undefined || v === null ? [] : [v];
const MAX_TEXT = 60_000;
const MAX_DEPTH = 12;

/** Text mit Zeilenumbrüchen; Elemente entfallen, auch wenn sie als Zeichen (&lt;p&gt;) dastehen */
function lines(v: Json | undefined): string {
  if (typeof v === 'number') return String(v);
  if (typeof v !== 'string') return '';
  let s = v.slice(0, MAX_TEXT);
  if (/&(?:amp;)?[a-z#0-9]{2,8};/i.test(s)) s = decodeEntities(decodeEntities(s));
  return s
    .replace(/<(?:br|\/p|\/li|\/div|\/h[1-6])\b[^<>]*>/gi, '\n')
    .replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
}
const text = (v: Json | undefined, max: number): string =>
  lines(v).replace(/\s+/g, ' ').trim().slice(0, max).trim();

const typed = (o: Obj, name: string) =>
  list(o['@type']).some(
    (t) => typeof t === 'string' && t.split(/[/#:]/).at(-1)!.toLowerCase() === name,
  );

function jsonBlocks(html: string): Json[] {
  const out: Json[] = [];
  const lower = html.toLowerCase();
  if (lower.length !== html.length) return out;
  for (let at = lower.indexOf('<script'); at >= 0;) {
    const open = lower.indexOf('>', at);
    const close = lower.indexOf('</script', open);
    if (open < 0 || close < 0) break;
    if (lower.slice(at, open).includes('ld+json')) {
      const raw = html
        .slice(open + 1, close)
        .replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, '')
        .replace(/(?:-->|\/\/\s*\]\]>|\]\]>)\s*$/, '');
      try {
        out.push(JSON.parse(raw) as Json);
      } catch {
        // Häufige Fehler: echte Umbrüche in Texten, Komma nach dem letzten Eintrag
        try {
          const fixed = raw.replace(/\p{Cc}+/gu, ' ').replace(/,\s*([}\]])/g, '$1');
          out.push(JSON.parse(fixed) as Json);
        } catch {
          /* unlesbar, vielleicht ist ein anderer Block gut */
        }
      }
    }
    at = lower.indexOf('<script', close);
  }
  return out;
}

/** Sucht das Rezept, auch in @graph, Listen oder als mainEntity; merkt sich Knoten mit @id */
function findRecipe(roots: Json[]): { recipe: Obj; ids: Map<string, Obj> } | null {
  const ids = new Map<string, Obj>();
  const found: Obj[] = [];
  const visit = (v: Json | undefined, depth: number) => {
    if (depth > MAX_DEPTH) return;
    if (Array.isArray(v)) for (const x of v) visit(x, depth + 1);
    if (!isObj(v)) return;
    if (typeof v['@id'] === 'string' && Object.keys(v).length > 1) ids.set(v['@id'], v);
    if (typed(v, 'recipe')) found.push(v);
    for (const x of Object.values(v)) if (typeof x === 'object') visit(x, depth + 1);
  };
  visit(roots, 0);
  const size = (o: Obj) =>
    list(o.recipeIngredient ?? o.ingredients).length + list(o.recipeInstructions).length;
  const recipe = found.sort((a, b) => size(b) - size(a))[0];
  return recipe ? { recipe, ids } : null;
}

/** Schritte aus Text, Listen, HowToStep und HowToSection */
function steps(v: Json | undefined, depth = 0): string[] {
  if (depth > MAX_DEPTH) return [];
  if (typeof v === 'string') return splitSteps(lines(v));
  if (Array.isArray(v)) {
    if (v.length === 1) return steps(v[0], depth + 1);
    return v.flatMap((x) =>
      typeof x === 'string'
        ? splitSteps(lines(x).replace(/\n+/g, x.length > 600 ? '\n' : ' '))
        : steps(x, depth + 1),
    );
  }
  if (!isObj(v)) return [];
  const inner = v.itemListElement ?? v.steps;
  const name = text(v.name, 200);
  if (typed(v, 'howtosection')) {
    const own = steps(inner ?? v.text, depth + 1);
    return name && own.length ? [`# ${name.replace(/:$/, '')}`, ...own] : own;
  }
  const own = text(v.text ?? v.description, 4000);
  if (own) return [own];
  if (inner !== undefined) {
    const parts = steps(inner, depth + 1);
    // Ein Schritt aus einzelnen Handgriffen bleibt ein Schritt
    return typed(v, 'howtostep') ? (parts.length ? [parts.join(' ')] : []) : parts;
  }
  if (isObj(v.item)) return steps(v.item, depth + 1);
  return name ? [name] : [];
}

const CATEGORIES: [RecipeCategory, RegExp][] = [
  ['drink', /getränk|drink|smoothie|cocktail|beverage|limonade/i],
  ['soup', /suppe|eintopf|soup|stew/i],
  ['salad', /salat|salad/i],
  ['breakfast', /frühstück|breakfast|brunch|müsli/i],
  ['dessert', /dessert|nachtisch|nachspeise|süßspeise|pudding|eis\b/i],
  [
    'baking',
    /back|kuchen|torte|brot|plätzchen|keks|muffin|gebäck|bread|cake|cookie|pastry|baking/i,
  ],
  ['side', /beilage|side dish|side\b|dip|sauce|soße/i],
  ['snack', /snack|vorspeise|fingerfood|appetizer|starter|häppchen/i],
  ['main', /haupt|main|dinner|lunch|abendessen|mittagessen|entree|pasta|auflauf/i],
];
/** Zuerst zählt, was die Seite selbst als Kategorie nennt, dann der Titel, dann Schlagworte */
function categoryOf(...hints: string[]): RecipeCategory | null {
  for (const hint of hints)
    for (const [category, re] of CATEGORIES) if (re.test(hint)) return category;
  return null;
}

const words = (v: Json | undefined): string[] =>
  list(v).flatMap((x) => text(isObj(x) ? x.name : x, 1000).split(/[,;|]/));

function nutrition(v: Json | undefined): Nutrition | null {
  const n = list(v).find(isObj);
  if (!n) return null;
  const read = (key: string, unit: string) => {
    const raw = text(n[key], 40)
      .replace(/\s*(?<![a-z])(?:kilokalorien|kilocalories|calories|calorie|cal)\b\.?/i, ' kcal')
      .replace(/\s*(?:grams?|gramm)\b/i, ' g')
      .replace(/(\d)(k?cal|m?g)\b/i, '$1 $2');
    if (!/\d/.test(raw)) return undefined;
    return /^[\d.,]+$/.test(raw) ? `${raw} ${unit}` : raw;
  };
  const sodium = /^([\d.]+)\s*(mg|g|)/i.exec(text(n.sodiumContent, 40));
  const all: Nutrition = {
    calories: read('calories', 'kcal'),
    protein: read('proteinContent', 'g'),
    carbs: read('carbohydrateContent', 'g'),
    fat: read('fatContent', 'g'),
    fiber: read('fiberContent', 'g'),
    sugar: read('sugarContent', 'g'),
    // Angegeben ist Natrium, auf Packungen hier steht Salz
    salt: sodium
      ? `${Math.round(Number(sodium[1]) * (sodium[2]!.toLowerCase() === 'g' ? 1 : 0.001) * 25) / 10} g`
      : undefined,
  };
  const known = Object.entries(all).filter(([, x]) => x);
  return known.length ? (Object.fromEntries(known) as Nutrition) : null;
}

function imageUrl(v: Json | undefined, ids: Map<string, Obj>, base: string): string | null {
  const all = list(v).flatMap((x) => {
    const o = isObj(x) && typeof x['@id'] === 'string' ? (ids.get(x['@id']) ?? x) : x;
    const src = isObj(o) ? list(o.url ?? o.contentUrl)[0] : o;
    const url = typeof src === 'string' ? webUrl(decodeEntities(src), base) : null;
    return url ? [{ url, width: isObj(o) ? Number(text(o.width, 10)) || 0 : 0 }] : [];
  });
  return all.sort((a, b) => b.width - a.width)[0]?.url ?? null;
}

/** Mikrodaten (itemscope, itemprop) in der Form von JSON-LD */
function microdata(html: string): Obj | null {
  const root = parseHtml(html);
  let scope: El | null = null;
  walk(root, (el) => {
    if (!scope && /schema\.org\/Recipe\/?$/i.test(el.attrs.itemtype ?? '')) scope = el;
  });
  if (!scope) return null;
  const plain = (el: El): string =>
    el.children
      .map((c) =>
        isEl(c)
          ? /^(?:p|li|div|br|h\d|tr)$/.test(c.tag)
            ? `\n${plain(c)}\n`
            : plain(c)
          : c.replace(/\s+/g, ' '),
      )
      .join('');
  const read = (el: El): Obj => {
    const out: Obj = { '@type': (el.attrs.itemtype ?? '').split('/').at(-1)! };
    const collect = (e: El) => {
      for (const c of e.children) {
        if (!isEl(c)) continue;
        const nested = 'itemscope' in c.attrs;
        for (const prop of (c.attrs.itemprop ?? '').split(/\s+/).filter(Boolean)) {
          if (prop.startsWith('@') || prop === '__proto__') continue;
          const a = c.attrs;
          const value: Json = nested
            ? read(c)
            : a.content ||
              (c.tag === 'time' && a.datetime) ||
              (/^(?:img|source)$/.test(c.tag) && (a.src || a['data-src'])) ||
              (/^(?:a|link)$/.test(c.tag) && /image|url/i.test(prop) && a.href) ||
              plain(c);
          const old = out[prop];
          out[prop] = old === undefined ? value : [...list(old), value];
        }
        if (!nested) collect(c);
      }
    };
    collect(el);
    return out;
  };
  return read(scope);
}

export function extractRecipe(html: string, base: string): ImportedRecipe | null {
  const ld = findRecipe(jsonBlocks(html));
  const ids = ld?.ids ?? new Map<string, Obj>();
  return (
    (ld && normalize(ld.recipe, ids, base)) ??
    ((o) => o && normalize(o, ids, base))(microdata(html))
  );
}

function normalize(r: Obj, ids: Map<string, Obj>, base: string): ImportedRecipe | null {
  const title = text(list(r.name ?? r.headline)[0], 200);
  const raw = list(r.recipeIngredient ?? r.ingredients);
  const ingredients = (raw.length === 1 ? lines(raw[0]).split('\n') : raw)
    .map((x) => text(isObj(x) ? (x.name ?? x.text) : x, 300))
    .filter(Boolean)
    .slice(0, 150);
  const method = steps(r.recipeInstructions)
    .flatMap((s) => (s.length > 1500 ? splitSteps(s) : [s]))
    .map((s) => s.slice(0, 2000).trim())
    .filter(Boolean)
    .slice(0, 100);
  if (!title || (!ingredients.length && !method.length)) return null;

  // Oft stehen "4" und "4 Portionen" nebeneinander: die Angabe mit Worten sagt mehr
  const yields = list(r.recipeYield ?? r.yield)
    .map((y) => parseServings(text(y, 100)))
    .filter((y) => y.servings);
  const amount = yields.find((y) => y.unit) ?? yields[0];
  const minutes = (v: Json | undefined) => durationMinutes(text(list(v)[0], 60));
  const prep = minutes(r.prepTime);
  const cook = minutes(r.cookTime);
  const category = words(r.recipeCategory).map((w) => w.trim());
  const keywords = [...category, ...words(r.recipeCuisine), ...words(r.keywords)]
    .map((w) => w.replace(/^#/, '').trim())
    .filter((w) => w.length > 1 && w.length <= 30);
  const tags = [...new Map(keywords.map((w) => [w.toLowerCase(), w])).values()].slice(0, 6);
  const by = list(r.author)[0];
  const author = isObj(by) && typeof by['@id'] === 'string' ? (ids.get(by['@id']) ?? by) : by;
  return {
    title,
    description: text(r.description, 600) || null,
    image: imageUrl(r.image, ids, base),
    author: text(isObj(author) ? author.name : author, 100) || null,
    category: categoryOf(category.join(' '), title, keywords.join(' ')),
    tags,
    servings: amount?.servings ?? null,
    servingsUnit: amount?.unit ?? null,
    prepMinutes: prep,
    totalMinutes: minutes(r.totalTime) ?? ((prep ?? 0) + (cook ?? 0) || null),
    ingredients,
    steps: method,
    nutrition: nutrition(r.nutrition),
  };
}
