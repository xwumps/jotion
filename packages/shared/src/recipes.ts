/**
 * Kochbuch: Zutaten lesen, umrechnen und zusammenzählen, Zeiten im Text finden, eingefügten Text
 * zerlegen. Reine Funktionen, damit Browser und Server dasselbe verstehen. Zutaten und Schritte
 * sind gespeichert als Zeilen, wie sie dastehen; eine Zeile mit "# " davor ist eine Überschrift.
 */

type Lang = 'de' | 'en';
/** g und ml als Grundeinheit; alles andere lässt sich nur mit sich selbst verrechnen */
type Dim = 'mass' | 'volume' | 'own';

interface UnitDef {
  dim: Dim;
  factor: number;
  de: [one: string, many: string];
  en: [one: string, many: string];
  /** Weitere Schreibweisen, klein und ohne Punkt am Ende */
  aliasDe?: string;
  aliasEn?: string;
}

const own = (
  de: [string, string],
  en: [string, string],
  aliasDe?: string,
  aliasEn?: string,
): UnitDef => ({ dim: 'own', factor: 1, de, en, aliasDe, aliasEn });
const metric = (dim: Dim, factor: number, label: string, aliasDe: string, aliasEn = '') => ({
  dim,
  factor,
  de: [label, label] as [string, string],
  en: [label, label] as [string, string],
  aliasDe,
  aliasEn,
});

const UNITS = {
  mg: metric('mass', 0.001, 'mg', 'milligramm', 'milligram milligrams'),
  g: metric('mass', 1, 'g', 'gr gramm', 'gram grams'),
  kg: metric('mass', 1000, 'kg', 'kilo kilogramm', 'kilogram kilograms kilos'),
  oz: metric('mass', 28.35, 'oz', '', 'ounce ounces'),
  lb: metric('mass', 453.6, 'lb', '', 'lbs pound pounds'),
  ml: metric('volume', 1, 'ml', 'milliliter', 'milliliters millilitre millilitres'),
  cl: metric('volume', 10, 'cl', 'zentiliter', 'centiliter centiliters'),
  dl: metric('volume', 100, 'dl', 'deziliter', 'deciliter deciliters'),
  l: metric('volume', 1000, 'l', 'liter', 'liters litre litres'),
  tsp: {
    dim: 'volume',
    factor: 5,
    de: ['TL', 'TL'],
    en: ['tsp', 'tsp'],
    aliasDe: 'teelöffel teel kl',
    aliasEn: 'teaspoon teaspoons tsps',
  },
  tbsp: {
    dim: 'volume',
    factor: 15,
    de: ['EL', 'EL'],
    en: ['tbsp', 'tbsp'],
    aliasDe: 'esslöffel eßlöffel essl',
    aliasEn: 'tablespoon tablespoons tbsps tbs',
  },
  cup: {
    dim: 'volume',
    factor: 240,
    de: ['Tasse', 'Tassen'],
    en: ['cup', 'cups'],
  },
  piece: own(['Stück', 'Stück'], ['piece', 'pieces'], 'stk st stücke', 'pc pcs'),
  pinch: own(['Prise', 'Prisen'], ['pinch', 'pinches'], 'msp messerspitze messerspitzen', 'dash'),
  clove: own(['Zehe', 'Zehen'], ['clove', 'cloves'], 'knoblauchzehe knoblauchzehen'),
  bunch: own(['Bund', 'Bund'], ['bunch', 'bunches'], 'bd bunde'),
  can: own(['Dose', 'Dosen'], ['can', 'cans'], 'büchse büchsen', 'tin tins'),
  pack: own(
    ['Packung', 'Packungen'],
    ['pack', 'packs'],
    'pck pkg pkt päckchen paket pakete packg beutel tüte tüten',
    'package packages packet packets bag bags',
  ),
  tub: own(['Becher', 'Becher'], ['tub', 'tubs']),
  jar: own(['Glas', 'Gläser'], ['jar', 'jars']),
  slice: own(['Scheibe', 'Scheiben'], ['slice', 'slices'], 'scheib'),
  leaf: own(['Blatt', 'Blätter'], ['leaf', 'leaves'], 'bl'),
  sprig: own(['Zweig', 'Zweige'], ['sprig', 'sprigs'], 'zweiglein stiel stiele'),
  stick: own(['Stange', 'Stangen'], ['stick', 'sticks'], '', 'stalk stalks'),
  head: own(['Kopf', 'Köpfe'], ['head', 'heads']),
  cube: own(['Würfel', 'Würfel'], ['cube', 'cubes']),
  handful: own(['Handvoll', 'Handvoll'], ['handful', 'handfuls'], 'hand'),
  drop: own(['Tropfen', 'Tropfen'], ['drop', 'drops'], 'spritzer', 'splash'),
  bottle: own(['Flasche', 'Flaschen'], ['bottle', 'bottles'], 'fl'),
} satisfies Record<string, UnitDef>;
export type UnitId = keyof typeof UNITS;
export const UNIT_IDS = Object.keys(UNITS) as [UnitId, ...UnitId[]];
const unitDef = (id: UnitId): UnitDef => UNITS[id];

const ALIASES = new Map<string, { id: UnitId; lang: Lang | null }>();
for (const id of UNIT_IDS) {
  const u = unitDef(id);
  const add = (words: string[], lang: Lang | null) => {
    for (const w of words) {
      const k = w.toLowerCase();
      if (k && !ALIASES.has(k)) ALIASES.set(k, { id, lang });
    }
  };
  add([u.de[0]], u.de[0] === u.en[0] ? null : 'de');
  add([u.de[1], ...(u.aliasDe ?? '').split(' ')], 'de');
  add([...u.en, ...(u.aliasEn ?? '').split(' ')], 'en');
}

export interface Quantity {
  amount: number;
  unit: UnitId | null;
}
export interface Ingredient {
  amount: number | null;
  /** Obere Grenze bei "2-3" */
  max: number | null;
  unit: UnitId | null;
  /** Sprache der geschriebenen Einheit; null bei g, ml und ohne Einheit */
  lang: Lang | null;
  name: string;
  /** Zusatz in Klammern oder nach dem Komma */
  note: string | null;
}

export const isHeading = (line: string) => line.startsWith('# ');
export const headingText = (line: string) => line.replace(/^#\s+/, '');

const VULGAR: Record<string, string> = {
  '½': '1/2',
  '¼': '1/4',
  '¾': '3/4',
  '⅓': '1/3',
  '⅔': '2/3',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅙': '1/6',
};
const plainFractions = (s: string) =>
  s
    .replace(
      /(\d?)\s*([½¼¾⅓⅔⅛⅜⅝⅞⅕⅖⅙])/g,
      (_, d: string, f: string) => `${d}${d && ' '}${VULGAR[f]}`,
    )
    .replace(/(\d)\s*\u2044\s*(\d)/g, '$1/$2');

const NUM = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?`;
const DASH = String.raw`-|\u2013|\u2014`;
const RANGE = `(${NUM})(?:\\s*(?:${DASH}|bis|to|oder|or)\\s*(${NUM}))?`;
const START = new RegExp(`^${RANGE}\\s*(.*)$`, 'iu');
const END = new RegExp(`^(\\D+?)[:\\s]+${RANGE}\\s*(\\p{L}+)\\.?$`, 'iu');

function toNumber(raw: string): number {
  const s = raw.trim();
  const mixed = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(s);
  if (mixed) return Number(mixed[1] ?? 0) + (Number(mixed[3]) ? +mixed[2]! / +mixed[3]! : 0);
  // "1.000 g" und "1,000 g" sind tausend, "0,125 l" nicht
  if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(s)) return Number(s.replace(/[.,]/, ''));
  return Number(s.replace(',', '.'));
}

const ABOUT = /^(?:ca\.?|circa|etwa|ungefähr|about|approx\.?|approximately)\s+/i;
const MODIFIER = /^(gehäufte[rn]?|geh\.|gestrichene[rn]?|gestr\.|heaped|heaping|level)\s+/i;
const ONE = /^(?:eine?[nrs]?|one|an?)\s+(halbe[nrs]?\s+)?(?!paar|wenig|bisschen|few|little)(.+)$/i;
const UNIT = /^(\p{L}+)\.?(?:\(\p{L}{1,3}\)|\/\p{L}{1,2}(?=\s))?\.?(?=\s|\(|$)\s*(.*)$/iu;

/** Eine Zeile der Zutatenliste, deutsch oder englisch: "1 ½ EL Öl", "200g Mehl", "2-3 Zwiebeln, gewürfelt" */
export function parseIngredient(line: string): Ingredient {
  const text = plainFractions(line.replace(/^[\s\-*•·▢☐□]+(?=\S)/, ''))
    .replace(/\s+/g, ' ')
    .trim()
    .replace(ABOUT, '');
  let amount: number | null = null;
  let max: number | null = null;
  let unit: UnitId | null = null;
  let lang: Lang | null = null;
  let rest = text;
  const notes: string[] = [];

  const read = (a: string, b: string | undefined) => {
    amount = toNumber(a);
    if (b === undefined) return;
    const top = toNumber(b);
    // "1-1/2 cups" meint eineinhalb
    if (top < 1 && amount >= 1) amount += top;
    else if (top > amount) max = top;
  };
  const start = START.exec(text);
  const end = start ? null : END.exec(text);
  const one = start ? null : ONE.exec(text);
  const trailing = end && ALIASES.get(end[4]!.toLowerCase());
  if (start && start[3]!.trim()) {
    read(start[1]!, start[2]);
    rest = start[3]!.trim();
  } else if (end && trailing) {
    read(end[2]!, end[3]);
    ({ id: unit, lang } = trailing);
    rest = end[1]!.trim();
  } else if (one) {
    amount = one[1] ? 0.5 : 1;
    rest = one[2]!;
  }
  if (amount !== null && !unit) {
    const mod = MODIFIER.exec(rest);
    const m = UNIT.exec(mod ? rest.slice(mod[0].length) : rest);
    const known = m && ALIASES.get(m[1]!.toLowerCase());
    // "2 Dosen" allein: Dann ist das Wort die Zutat
    if (known && m[2]) {
      ({ id: unit, lang } = known);
      if (/^knoblauchzehen?$/i.test(m[1]!)) {
        // steckt im Wort
        notes.push(m[2]);
        rest = 'Knoblauch';
      } else rest = m[2].replace(/^of\s+/i, '');
      if (mod) notes.push(mod[1]!);
    } else if (known && /^knoblauchzehen?$/i.test(m[1]!)) {
      ({ id: unit, lang } = known);
      rest = 'Knoblauch';
    }
  }
  let name = rest.replace(/(^|\s)\(([^)]*)\)/g, (_, gap: string, inner: string) => {
    if (inner.trim()) notes.push(inner.trim());
    return gap;
  });
  const comma = /,\s/.exec(name);
  if (comma) {
    notes.push(name.slice(comma.index + 1).trim());
    name = name.slice(0, comma.index);
  }
  name = name.replace(/\s+/g, ' ').trim();
  return {
    amount,
    max,
    unit,
    lang,
    name: name || rest || text,
    note: notes.filter(Boolean).join(', ') || null,
  };
}

/** Einheit, die nach dem Umrechnen besser passt: 1500 g werden 1,5 kg, 1/3 EL wird 1 TL */
function tidy(q: Quantity): Quantity {
  const { amount: n, unit } = q;
  if (unit === 'g' && n >= 1000) return { amount: n / 1000, unit: 'kg' };
  if (unit === 'kg' && n < 1) return { amount: n * 1000, unit: 'g' };
  if (unit === 'ml' && n >= 1000) return { amount: n / 1000, unit: 'l' };
  if (unit === 'l' && n < 1) return { amount: n * 1000, unit: 'ml' };
  if (unit === 'tbsp' && n < 0.95) return { amount: n * 3, unit: 'tsp' };
  if (unit === 'tsp' && n >= 3 && Math.abs((n / 3) * 2 - Math.round((n / 3) * 2)) < 0.01)
    return { amount: n / 3, unit: 'tbsp' };
  return q;
}

const PARTS: [number, string][] = [
  [0, ''],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [1 / 2, '½'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [1, ''],
];
const METRIC = new Set<UnitId | null>(['mg', 'g', 'kg', 'ml', 'cl', 'dl', 'l']);

/** Zahl, wie man sie in der Küche liest: 333 g, 1,5 kg, 1½ Zwiebeln */
export function formatAmount(n: number, unit: UnitId | null, locale: string): string {
  const decimal = (digits: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
  if (METRIC.has(unit)) {
    if (unit === 'kg' || unit === 'l') return decimal(n < 1 ? 3 : 2);
    return decimal(n >= 10 ? 0 : 1);
  }
  if (n >= 10) return decimal(0);
  if (n < 0.06) return decimal(2);
  if (n < 0.2) return '⅛';
  const whole = Math.floor(n);
  const [value, sign] = PARTS.reduce((a, b) =>
    Math.abs(b[0] - (n - whole)) < Math.abs(a[0] - (n - whole)) ? b : a,
  );
  const full = whole + (value === 1 ? 1 : 0);
  return `${full || !sign ? full : ''}${sign}`;
}

export function unitLabel(unit: UnitId, amount: number, lang: string): string {
  return unitDef(unit)[lang.startsWith('en') ? 'en' : 'de'][amount > 1 ? 1 : 0];
}

/** Menge mit Einheit, "" ohne Menge. factor: gewünschte durch angegebene Portionen */
export function formatQuantity(
  q: { amount: number | null; max?: number | null; unit: UnitId | null; lang?: Lang | null },
  locale: string,
  factor = 1,
): string {
  if (q.amount === null) return '';
  let low: Quantity = { amount: q.amount * factor, unit: q.unit };
  let high = q.max == null ? null : q.max * factor;
  if (factor !== 1) {
    const top = tidy({ amount: high ?? low.amount, unit: q.unit });
    // Beide Grenzen in derselben Einheit
    const ratio = top.amount / (high ?? low.amount);
    low = { amount: low.amount * ratio, unit: top.unit };
    if (high !== null) high = top.amount;
  }
  const from = formatAmount(low.amount, low.unit, locale);
  const to = high === null ? from : formatAmount(high, low.unit, locale);
  const number = from === to ? from : `${from}-${to}`;
  return low.unit
    ? `${number} ${unitLabel(low.unit, high ?? low.amount, q.lang ?? locale)}`
    : number;
}

/** Name passend zur Menge: "Zwiebel(n)" wird Zwiebel oder Zwiebeln */
export function ingredientName(i: Ingredient, factor = 1): string {
  const many = !!i.unit || i.amount === null || (i.max ?? i.amount) * factor > 1;
  return i.name.replace(/(\p{L})\((\p{L}{1,3})\)/gu, (_, a: string, b: string) =>
    many ? a + b : a,
  );
}

/** Ganze Zeile mit umgerechneter Menge */
export function scaleLine(line: string, factor: number, locale: string): string {
  const i = parseIngredient(line);
  return [formatQuantity(i, locale, factor), ingredientName(i, factor), i.note && `(${i.note})`]
    .filter(Boolean)
    .join(' ');
}

// ---------------------------------------------------------------- Vergleichen und Zusammenzählen

/** Sagt etwas über Größe oder Zubereitung, nicht über die Ware */
const FILLER = new Set(
  (
    'frisch klein mittelgroß groß gehackt gewürfelt gerieben geschält fein grob geschnitten weich ' +
    'kalt warm lauwarm heiß flüssig gut etwas reif ganz zimmerwarm bio evtl eventuell ' +
    'fresh small medium large chopped diced grated peeled finely roughly sliced soft softened cold ' +
    'warm hot ripe whole some melted minced optional zum zur für nach the of'
  ).split(' '),
);
const IRREGULAR: Record<string, string> = {
  eier: 'ei',
  äpfel: 'apfel',
  blätter: 'blatt',
  nüsse: 'nuss',
  eggs: 'egg',
  leaves: 'leaf',
};
/** Gemeinsame Form von Ein- und Mehrzahl; nur zum Vergleichen, nie zum Anzeigen */
function stem(word: string): string {
  const w = word.toLowerCase();
  if (IRREGULAR[w]) return IRREGULAR[w];
  for (const [many, one] of Object.entries(IRREGULAR))
    if (many.length > 4 && w.endsWith(many)) return w.slice(0, -many.length) + one;
  if (w.length < 5) return w;
  if (/ies$/.test(w)) return `${w.slice(0, -3)}y`;
  if (/oes$/.test(w)) return w.slice(0, -2);
  if (/[^aeiou]e[lr]n$|en$/.test(w)) return w.slice(0, -1);
  if (/[^s]s$/.test(w)) return w.slice(0, -1);
  return w;
}
const FILLER_ENDING = /(?:e[nrsm]?)$/;
const isFiller = (w: string) => FILLER.has(w) || FILLER.has(w.replace(FILLER_ENDING, ''));

/** Schlüssel für "dieselbe Zutat": "2 große Zwiebeln, gehackt" und "1 Zwiebel" ergeben dasselbe */
export function ingredientKey(name: string): string {
  const words = name
    .replace(/(\p{L})\(\p{L}{1,3}\)/gu, '$1')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/,\s.*$/, '')
    .toLowerCase()
    .match(/[\p{L}\d%]+/gu);
  const kept = (words ?? []).filter((w) => !isFiller(w));
  return (kept.length ? kept : (words ?? [])).map(stem).join(' ') || name.trim().toLowerCase();
}

/** Kommt die gesuchte Zutat vor? Findet Kirschtomaten bei "Tomate", aber Reis nicht bei "Ei" */
export function matchesIngredient(query: string, name: string): boolean {
  const words = ingredientKey(name).split(' ');
  return ingredientKey(query)
    .split(' ')
    .every((q) => words.some((w) => w === q || (q.length >= 4 && w.includes(q))));
}

const dimOf = (u: UnitId | null) =>
  u === null || u === 'piece' ? 'piece' : unitDef(u).dim === 'own' ? u : unitDef(u).dim;
const SPOONS = new Set<UnitId | null>(['tsp', 'tbsp']);
const round = (n: number) => Math.round(n * 10_000) / 10_000;

/** Zählt eine Menge dazu. Was sich nicht umrechnen lässt (g und Stück), bleibt nebeneinander stehen */
export function addQuantity(parts: Quantity[], q: Quantity): Quantity[] {
  const dim = dimOf(q.unit);
  const at = parts.findIndex((p) => dimOf(p.unit) === dim);
  if (at < 0) return [...parts, { amount: round(q.amount), unit: q.unit }];
  const old = parts[at]!;
  let sum: Quantity;
  if (old.unit === q.unit || dim === 'piece')
    sum = { amount: old.amount + q.amount, unit: old.unit };
  else {
    const target: UnitId =
      SPOONS.has(old.unit) && SPOONS.has(q.unit) ? 'tbsp' : dim === 'mass' ? 'g' : 'ml';
    const base = (p: Quantity) => p.amount * unitDef(p.unit!).factor;
    sum = { amount: (base(old) + base(q)) / unitDef(target).factor, unit: target };
  }
  return parts.map((p, i) => (i === at ? { ...sum, amount: round(sum.amount) } : p));
}

/** "1,5 kg", "200 g + 2 EL" */
export const formatParts = (parts: Quantity[], locale: string) =>
  parts
    .map((p) => formatQuantity(tidy(p), locale))
    .filter(Boolean)
    .join(' + ');

export interface ShoppingNeed {
  key: string;
  name: string;
  parts: Quantity[];
  recipeIds: string[];
}
/** Zutaten mehrerer Rezepte zu einer Liste: gleiche Waren einmal, Mengen addiert */
export function collectNeeds(
  recipes: { id: string; ingredients: string[]; factor: number }[],
): ShoppingNeed[] {
  const needs = new Map<string, ShoppingNeed>();
  for (const r of recipes)
    for (const line of r.ingredients) {
      if (isHeading(line)) continue;
      const i = parseIngredient(line);
      const key = ingredientKey(i.name);
      // Kommt aus der Leitung
      if (/^(?:leitungs)?wasser$|^water$/.test(key)) continue;
      const need = needs.get(key) ?? { key, name: '', parts: [], recipeIds: [] };
      need.name ||= ingredientName(i, r.factor);
      if (i.amount !== null)
        need.parts = addQuantity(need.parts, {
          amount: (i.max ?? i.amount) * r.factor,
          unit: i.unit,
        });
      if (!need.recipeIds.includes(r.id)) need.recipeIds.push(r.id);
      needs.set(key, need);
    }
  return [...needs.values()];
}

// ---------------------------------------------------------------- Abteilungen im Laden

/** Reihenfolge wie beim Gang durch den Laden */
export const DEPARTMENTS = [
  'produce',
  'bakery',
  'meat',
  'dairy',
  'pantry',
  'spices',
  'sweets',
  'frozen',
  'drinks',
  'household',
  'other',
] as const;
export type Department = (typeof DEPARTMENTS)[number];

/** Wortteile; es gewinnt der genaueste, dann der längste Treffer, damit "Tomatenmark" nicht beim Gemüse landet */
const GOODS: Record<Exclude<Department, 'other'>, string> = {
  produce:
    'tomate kartoffel zwiebel knoblauch karotte möhre paprika zucchini aubergine gurke salat spinat brokkoli blumenkohl kohl lauch porree sellerie champignon pilz kürbis fenchel spargel radieschen rucola avocado ingwer chili apfel birne banane zitrone limette orange beere traube kirsch pfirsich mango ananas melone kiwi petersilie basilikum schnittlauch koriandergrün minze dill rosmarin thymian salbei kräuter rote_bete mangold frühlingszwiebel schalotte granatapfel pflaume rettich potato onion garlic carrot pepper cucumber lettuce spinach broccoli cabbage leek celery mushroom pumpkin squash ginger apple pear lemon lime berry grape cherry peach parsley basil chive mint cilantro rosemary thyme scallion shallot tomato eggplant obst gemüse suppengrün',
  bakery: 'brot brötchen toast baguette croissant bagel ciabatta fladenbrot bread bun roll',
  meat: 'hack hackfleisch fleisch hähnchen huhn hühnchen pute rind schwein lamm speck schinken wurst würstchen salami bacon steak schnitzel filet lachs thunfisch fisch garnele shrimp forelle kabeljau chicken beef pork turkey ham sausage salmon tuna fish prawn cod mince chorizo aufschnitt',
  dairy:
    'milch butter sahne schmand quark joghurt käse mozzarella parmesan feta ricotta mascarpone gouda emmentaler frischkäse crème_fraîche creme_fraiche ei margarine tofu milk cream yogurt yoghurt cheese egg cheddar sour_cream hefe_frisch skyr',
  pantry:
    'mehl zucker nudel spaghetti pasta penne lasagne reis linse bohne kichererbse mais haferflocke müsli cornflakes couscous bulgur quinoa grieß tomatenmark passata passiert stückig dosentomate brühe backpulver hefe natron speisestärke stärke vanille gelatine puddingpulver nuss mandel haselnuss walnuss erdnuss rosine sesam kokosmilch kokosraspel senf ketchup mayonnaise marmelade honig sirup semmelbrösel paniermehl kokosflocke tortilla wrap flour sugar noodle rice lentil bean chickpea oat stock broth baking_powder baking_soda yeast cornstarch nut almond walnut peanut coconut_milk mustard honey jam breadcrumb tomato_paste kapern oliven_schwarz oliven_grün erbse pea erdnussbutter peanut_butter',
  spices:
    'salz pfeffer paprikapulver curry zimt muskat oregano kreuzkümmel kümmel kurkuma lorbeer nelke chilipulver chiliflocke gewürz öl olivenöl essig balsamico sojasauce sojasoße tabasco knoblauchpulver zwiebelpulver ingwerpulver salt black_pepper cinnamon nutmeg cumin turmeric bay_leaf spice oil vinegar soy_sauce paprika_edelsüß paprika_rosenscharf koriander worcester garlic_powder',
  sweets:
    'schokolade kakao keks gummibärchen chips eis_am_stiel praline bonbon kuvertüre chocolate cocoa cookie candy crisps salzstange',
  frozen: 'tk tiefkühl pommes speiseeis vanilleeis eiswürfel frozen fischstäbchen blätterteig',
  drinks:
    'saft limo cola bier wein mineralwasser sprudel kaffee tee espresso sekt juice beer wine coffee tea soda apfelsaft orangensaft weißwein rotwein',
  household:
    'toilettenpapier klopapier küchenrolle spülmittel waschmittel müllbeutel alufolie backpapier frischhaltefolie seife shampoo zahnpasta zahnbürste duschgel taschentuch taschentücher schwamm batterie reiniger spülmaschinentab windel katzenfutter hundefutter serviette toilet_paper paper_towel detergent soap toothpaste trash_bag foil parchment',
};
const DICTIONARY = Object.entries(GOODS).flatMap(([dep, words]) =>
  words.split(' ').map((w) => ({
    dep: dep as Department,
    words: w.split('_').map(stem),
    size: w.length,
  })),
);

export function departmentOf(name: string): Department {
  const words = ingredientKey(name).split(' ');
  let best: { dep: Department; score: number } = { dep: 'other', score: 0 };
  for (const d of DICTIONARY) {
    let exact = 0;
    const hit = d.words.every((q) =>
      words.some((w) => {
        if (w === q) exact += 2;
        // Zusammengesetzte Wörter sind, was hinten steht: Butterkekse sind Kekse
        else if (q.length >= 4 && (w.endsWith(q) || w.endsWith(`${q}e`))) exact += 1;
        else return q.length >= 4 && w.startsWith(q);
        return true;
      }),
    );
    const score = hit ? 1 + exact * 100 + d.size : 0;
    if (score > best.score) best = { dep: d.dep, score };
  }
  return best.dep;
}

// ---------------------------------------------------------------- Zeiten

export interface StepPiece {
  s: string;
  /** Aus dieser Stelle lässt sich ein Timer machen */
  seconds?: number;
}
const COUNT = String.raw`(?:${NUM}|eine[rn]?|one|an?)`;
const HOURS = String.raw`(?:stunden?|std\b\.?|hours?|hrs?\b\.?|h\b)`;
const MINUTES = String.raw`(?:minuten?|min\b\.?|minutes?|mins?\b\.?)`;
const SECONDS = String.raw`(?:sekunden?|sek\b\.?|seconds?|secs?\b\.?)`;
const TIME = new RegExp(
  String.raw`(?<![\p{L}\d.,/])(?:` +
    String.raw`(?<half>(?:eine[rn]?\s+)?halbe[rn]?\s+stunde|half\s+an\s+hour)|` +
    `(?<h>${COUNT})(?:\\s*(?:${DASH}|bis|to)\\s*(?:${NUM}))?[\\s-]*${HOURS}` +
    `(?:\\s*(?:und|and|,)?\\s*(?<hm>\\d+)\\s*${MINUTES})?|` +
    `(?<m>${COUNT})(?:\\s*(?:${DASH}|bis|to)\\s*(?:${NUM}))?[\\s-]*${MINUTES}|` +
    `(?<s>${COUNT})(?:\\s*(?:${DASH}|bis|to)\\s*(?:${NUM}))?[\\s-]*${SECONDS}` +
    String.raw`)(?!\p{L})`,
  'giu',
);
const count = (raw: string) => (/\d/.test(raw) ? toNumber(raw) : 1);

/** Zerlegt einen Schritt an seinen Zeitangaben. Bei "8 bis 10 Minuten" zählt die kürzere Zeit */
export function splitTimes(step: string): StepPiece[] {
  const text = plainFractions(step);
  const out: StepPiece[] = [];
  let at = 0;
  for (const m of text.matchAll(TIME)) {
    const g = m.groups!;
    const seconds = Math.round(
      g.half
        ? 1800
        : g.h
          ? count(g.h) * 3600 + Number(g.hm ?? 0) * 60
          : g.m
            ? count(g.m) * 60
            : count(g.s!),
    );
    if (seconds < 5 || seconds > 48 * 3600) continue;
    if (m.index > at) out.push({ s: text.slice(at, m.index) });
    out.push({ s: m[0], seconds });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ s: text.slice(at) });
  return out;
}

/** Minuten aus "PT1H30M", "P0DT0H45M" oder Text wie "1 Std. 15 Min."; null ohne Angabe */
export function durationMinutes(raw: string): number | null {
  const iso =
    /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(
      raw.trim(),
    );
  const minutes = iso
    ? +(iso[1] ?? 0) * 1440 + +(iso[2] ?? 0) * 60 + +(iso[3] ?? 0) + +(iso[4] ?? 0) / 60
    : splitTimes(raw).reduce((n, p) => n + (p.seconds ?? 0) / 60, 0);
  const n = Math.round(minutes);
  return n > 0 && n <= 14 * 1440 ? n : null;
}

/** "4 Portionen" ist 4, "12 Muffins" ist 12 mit eigenem Namen */
export function parseServings(raw: string): { servings: number | null; unit: string | null } {
  const m = /(\d+)(?:\s*(?:-|\u2013|\u2014|bis|to)\s*\d+)?\s*(.*)$/s.exec(raw.trim());
  const n = m ? Number(m[1]) : 0;
  if (!m || n < 1 || n > 200) return { servings: null, unit: null };
  const unit = m[2]!
    .replace(/\(.*$|[.,;:].*$/s, '')
    .replace(/\s+/g, ' ')
    .trim();
  const plain = /^(?:portion|person|pers\b|serving|people|serves|stück|erwachsene)/i.test(unit);
  return { servings: n, unit: plain || !unit ? null : unit.slice(0, 40) };
}

// ---------------------------------------------------------------- Eingefügter Text

/** Lange Texte ohne Absätze in Schritte von wenigen Sätzen teilen */
export function splitSteps(text: string): string[] {
  const lines = text
    .split(/\n+/)
    .map((l) =>
      l
        .replace(/^\s*(?:(?:schritt|step)\s*\d+\s*[:.)-]?|\d{1,2}\s*[.)](?!\d)|[-*•])\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
  if (lines.length !== 1 || lines[0]!.length < 280) return lines;
  const out: string[] = [];
  for (const sentence of lines[0]!.split(/(?<=\p{L}{4,}[.!])\s+(?=\p{Lu})/u)) {
    const last = out.at(-1);
    if (last && last.length + sentence.length < 180) out[out.length - 1] = `${last} ${sentence}`;
    else out.push(sentence);
  }
  return out;
}

export interface ParsedRecipe {
  title: string;
  servings: number | null;
  servingsUnit: string | null;
  minutes: number | null;
  ingredients: string[];
  steps: string[];
}
const HEAD_INGREDIENTS = /^(?:die\s+)?(?:zutaten|ingredients)\b(.*)$/i;
const HEAD_STEPS =
  /^(?:(?:und\s+)?so\s+geht'?s|zubereitung(?!szeit)|anleitung|arbeitsschritte|schritte|directions|instructions|method|preparation(?!\s+time)|steps)\b\s*:?\s*(.*)$/i;
const HEAD_END = /^(?:nährwerte|nutrition|notizen|notes|tipps?|tips?|guten appetit)\b/i;
const SERVES =
  /(?:für|serves|ergibt|makes|yield:?|portionen:?|servings:?)\s*:?\s*\d+|^\d+\s*(?:portionen|personen|servings)/i;
const TOTAL_TIME =
  /^(?:gesamtzeit|zubereitungszeit|dauer|arbeitszeit|zeit|total time|time|cook time|prep time)\b/i;

/** Rezept als Text, z. B. aus einer Nachricht: Überschriften nutzen, sonst an den Mengen erkennen */
export function parseRecipeText(text: string): ParsedRecipe {
  const lines = text
    .slice(0, 50_000)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim());
  const out: ParsedRecipe = {
    title: '',
    servings: null,
    servingsUnit: null,
    minutes: null,
    ingredients: [],
    steps: [],
  };
  let part: 'top' | 'ingredients' | 'steps' | 'end' = 'top';
  let headed = false;
  const steps: string[] = [];
  const serves = (l: string) => {
    const s = parseServings(l.slice(Math.max(0, l.search(/\d/))));
    out.servings ??= s.servings;
    out.servingsUnit ??= s.unit;
  };
  for (const raw of lines) {
    if (!raw) continue;
    const line = raw.replace(/^#+\s*/, '').replace(/\*\*/g, '');
    const plain = line.replace(/:$/, '');
    const ing = HEAD_INGREDIENTS.exec(line);
    if (ing && line.length < 60) {
      part = 'ingredients';
      headed = true;
      if (/\d/.test(ing[1]!)) serves(ing[1]!);
      continue;
    }
    const step = HEAD_STEPS.exec(line);
    if (step && (line.length < 40 || /^[^\s:]+:/.test(line))) {
      part = 'steps';
      headed = true;
      if (step[1]) steps.push(step[1]);
      continue;
    }
    if (headed && HEAD_END.test(line) && line.length < 40) {
      part = 'end';
      continue;
    }
    if (part === 'end') continue;
    if (line.length < 60 && part !== 'steps') {
      if (TOTAL_TIME.test(line) && durationMinutes(line)) {
        out.minutes = Math.max(out.minutes ?? 0, durationMinutes(line)!);
        continue;
      }
      if (SERVES.test(line) && !/^\d+\s*(?:g|ml|el|tl)\b/i.test(line)) {
        serves(line);
        if (out.title) continue;
      }
    }
    if (!out.title && part === 'top') {
      out.title = plain.slice(0, 200);
      continue;
    }
    if (part === 'top') {
      // Ohne Überschriften: Zeilen mit Menge sind Zutaten, lange oder nummerierte sind Schritte
      const listed = /^\s*(?:\d{1,2}\s*[.)]\s|schritt|step)/i.test(line);
      const i = parseIngredient(line);
      if (!listed && line.length < 80 && !/[.!]$/.test(line)) {
        if (i.amount !== null || out.ingredients.length) {
          out.ingredients.push(i.amount === null && line.endsWith(':') ? `# ${plain}` : line);
          continue;
        }
      }
      if (listed || line.length >= 40 || out.ingredients.length) steps.push(line);
      continue;
    }
    const heading = line.endsWith(':') && line.length < 60;
    if (part === 'ingredients')
      out.ingredients.push(heading ? `# ${plain}` : line.replace(/^[-*•▢☐]\s*/, ''));
    else steps.push(heading ? `# ${plain}` : line);
  }
  out.steps = splitSteps(steps.join('\n'));
  return out;
}
