import { describe, expect, it } from 'vitest';
import {
  addQuantity,
  collectNeeds,
  departmentOf,
  durationMinutes,
  formatParts,
  ingredientKey,
  matchesIngredient,
  parseIngredient,
  parseRecipeText,
  parseServings,
  scaleLine,
  splitSteps,
  splitTimes,
} from './recipes';

const short = (line: string) => {
  const i = parseIngredient(line);
  return [i.amount, i.max, i.unit, i.name, i.note];
};

describe('Zutaten lesen', () => {
  it.each([
    ['200 g Mehl', [200, null, 'g', 'Mehl', null]],
    ['200g Mehl', [200, null, 'g', 'Mehl', null]],
    ['1 ½ EL Öl', [1.5, null, 'tbsp', 'Öl', null]],
    ['1½ EL Öl', [1.5, null, 'tbsp', 'Öl', null]],
    ['½ TL Salz', [0.5, null, 'tsp', 'Salz', null]],
    ['1 1/2 cups of milk', [1.5, null, 'cup', 'milk', null]],
    ['1-1/2 cups milk', [1.5, null, 'cup', 'milk', null]],
    ['2-3 Zwiebeln, fein gehackt', [2, 3, null, 'Zwiebeln', 'fein gehackt']],
    ['2 bis 3 EL Zucker', [2, 3, 'tbsp', 'Zucker', null]],
    ['0,125 l Milch', [0.125, null, 'l', 'Milch', null]],
    ['1.000 g Kartoffeln', [1000, null, 'g', 'Kartoffeln', null]],
    ['ca. 1,5 kg Kürbis', [1.5, null, 'kg', 'Kürbis', null]],
    ['eine Prise Salz', [1, null, 'pinch', 'Salz', null]],
    ['eine halbe Zitrone', [0.5, null, null, 'Zitrone', null]],
    ['2 Zehe/n Knoblauch', [2, null, 'clove', 'Knoblauch', null]],
    ['3 Knoblauchzehen', [3, null, 'clove', 'Knoblauch', null]],
    ['1 Dose Tomaten (400 g)', [1, null, 'can', 'Tomaten', '400 g']],
    ['1 geh. TL Backpulver', [1, null, 'tsp', 'Backpulver', 'geh.']],
    ['1 Pck. Vanillezucker', [1, null, 'pack', 'Vanillezucker', null]],
    ['3 Ei(er)', [3, null, null, 'Ei(er)', null]],
    ['Mehl: 500 g', [500, null, 'g', 'Mehl', null]],
    ['Salz und Pfeffer', [null, null, null, 'Salz und Pfeffer', null]],
    ['2 Dosen', [2, null, null, 'Dosen', null]],
    ['ein paar Blätter Basilikum', [null, null, null, 'ein paar Blätter Basilikum', null]],
    ['2 große Eier', [2, null, null, 'große Eier', null]],
    ['- 100 ml Sahne', [100, null, 'ml', 'Sahne', null]],
  ])('%s', (line, expected) => expect(short(line)).toEqual(expected));
});

describe('Umrechnen', () => {
  it.each([
    ['200 g Mehl', 1.5, '300 g Mehl'],
    ['250 g Mehl', 4 / 3, '333 g Mehl'],
    ['750 g Mehl', 2, '1,5 kg Mehl'],
    ['1 kg Kartoffeln', 0.5, '500 g Kartoffeln'],
    ['0,5 l Milch', 1, '0,5 l Milch'],
    ['0,5 l Milch', 0.5, '250 ml Milch'],
    ['1 EL Öl', 1 / 3, '1 TL Öl'],
    ['1 ½ TL Salz', 2, '1 EL Salz'],
    ['1 Zwiebel(n)', 1.5, '1½ Zwiebeln'],
    ['1 Zwiebel(n)', 0.5, '½ Zwiebel'],
    ['2-3 Tomaten, reif', 2, '4-6 Tomaten (reif)'],
    ['1 Zehe Knoblauch', 3, '3 Zehen Knoblauch'],
    ['1/3 cup sugar', 2, '⅔ cup sugar'],
    ['3 Eier', 1 / 3, '1 Eier'],
    ['800-1200 g Hack', 2, '1,6-2,4 kg Hack'],
    ['Salz', 3, 'Salz'],
  ])('%s mal %f', (line, factor, expected) =>
    expect(scaleLine(line, factor, 'de')).toBe(expected),
  );
  it('englische Schreibweise', () => {
    expect(scaleLine('1 cup flour', 2.5, 'en')).toBe('2½ cups flour');
    expect(scaleLine('1.5 kg potatoes', 1, 'en')).toBe('1.5 kg potatoes');
  });
});

describe('Zusammenzählen', () => {
  it('erkennt gleiche Zutaten trotz Mehrzahl, Größe und Zubereitung', () => {
    const same = [
      ['Zwiebeln, gewürfelt', 'große Zwiebel'],
      ['Eier (Größe M)', 'Ei(er)'],
      ['frische Tomaten', 'Tomate'],
      ['Äpfel', 'Apfel'],
      ['potatoes', 'large potato'],
    ];
    for (const [a, b] of same) expect(ingredientKey(a!), a).toBe(ingredientKey(b!));
    expect(ingredientKey('Weizenmehl')).not.toBe(ingredientKey('Dinkelmehl'));
    expect(ingredientKey('Reis')).not.toBe(ingredientKey('Ei'));
  });
  it('rechnet um und lässt stehen, was nicht zusammenpasst', () => {
    let parts = addQuantity([], { amount: 800, unit: 'g' });
    parts = addQuantity(parts, { amount: 0.7, unit: 'kg' });
    expect(formatParts(parts, 'de')).toBe('1,5 kg');
    parts = addQuantity(parts, { amount: 2, unit: null });
    expect(formatParts(parts, 'de')).toBe('1,5 kg + 2');
    expect(
      formatParts(addQuantity([{ amount: 2, unit: 'tbsp' }], { amount: 3, unit: 'tsp' }), 'de'),
    ).toBe('3 EL');
    expect(
      formatParts(addQuantity([{ amount: 2, unit: 'tbsp' }], { amount: 100, unit: 'ml' }), 'de'),
    ).toBe('130 ml');
  });
  it('mehrere Rezepte zu einer Liste', () => {
    const needs = collectNeeds([
      { id: 'a', factor: 2, ingredients: ['# Teig', '250 g Mehl', '1 Ei', '100 ml Wasser'] },
      { id: 'b', factor: 1, ingredients: ['1 kg Mehl', '2-3 Eier', 'Salz'] },
    ]);
    expect(needs.map((n) => [n.name, formatParts(n.parts, 'de'), n.recipeIds])).toEqual([
      ['Mehl', '1,5 kg', ['a', 'b']],
      ['Ei', '5', ['a', 'b']],
      ['Salz', '', ['b']],
    ]);
  });
  it('sucht nach Zutaten', () => {
    expect(matchesIngredient('tomate', 'Kirschtomaten')).toBe(true);
    expect(matchesIngredient('Eier', 'Ei')).toBe(true);
    expect(matchesIngredient('ei', 'Reis')).toBe(false);
    expect(matchesIngredient('ei', 'Weizenmehl')).toBe(false);
  });
  it.each([
    ['Tomaten', 'produce'],
    ['Tomatenmark', 'pantry'],
    ['Olivenöl', 'spices'],
    ['Eier', 'dairy'],
    ['Buttermilch', 'dairy'],
    ['Rinderhackfleisch', 'meat'],
    ['Paprikapulver', 'spices'],
    ['Vollkornbrot', 'bakery'],
    ['Butterkekse', 'sweets'],
    ['Apfelsaft', 'drinks'],
    ['Klopapier', 'household'],
    ['black pepper', 'spices'],
    ['Kokosmilch', 'pantry'],
    ['Geschenk für Alex', 'other'],
  ])('%s liegt bei %s', (name, dep) => expect(departmentOf(name)).toBe(dep));
});

describe('Zeiten', () => {
  it.each([
    ['20 Minuten backen', 1200],
    ['8 bis 10 Min. kochen', 480],
    ['1 Stunde 30 Minuten ruhen', 5400],
    ['1 ½ Stunden gehen lassen', 5400],
    ['eine halbe Stunde kühlen', 1800],
    ['etwa eine Stunde schmoren', 3600],
    ['30 Sek. anrösten', 30],
    ['Simmer for 1 hour and 15 minutes', 4500],
    ['bake 25-30 min', 1500],
    ['nach 5-minütiger Pause', undefined],
    ['2 Minis dazu', undefined],
    ['200 g Mehl bei 180 Grad', undefined],
  ])('%s', (text, seconds) =>
    expect(splitTimes(text).find((p) => p.seconds)?.seconds).toBe(seconds),
  );
  it('mehrere Zeiten, der Text bleibt vollständig', () => {
    const text = 'Erst 5 Minuten braten, dann 1 Std. schmoren.';
    const pieces = splitTimes(text);
    expect(pieces.map((p) => p.s).join('')).toBe(text);
    expect(pieces.filter((p) => p.seconds)).toHaveLength(2);
  });
  it('ISO-Dauern und Portionen', () => {
    expect(durationMinutes('PT1H30M')).toBe(90);
    expect(durationMinutes('P0DT0H45M')).toBe(45);
    expect(durationMinutes('P1DT2H')).toBe(1560);
    expect(durationMinutes('PT0M')).toBeNull();
    expect(durationMinutes('1 Std. 15 Min.')).toBe(75);
    expect(durationMinutes('schnell')).toBeNull();
    expect(parseServings('4 Portionen')).toEqual({ servings: 4, unit: null });
    expect(parseServings('Für 4-6 Personen')).toEqual({ servings: 4, unit: null });
    expect(parseServings('12 Muffins')).toEqual({ servings: 12, unit: 'Muffins' });
    expect(parseServings('eine Form')).toEqual({ servings: null, unit: null });
  });
});

describe('Text einfügen', () => {
  it('mit Überschriften', () => {
    const r = parseRecipeText(`Pfannkuchen
Zubereitungszeit: 25 Minuten

Zutaten für 4 Personen:
Für den Teig:
- 250 g Mehl
- 500 ml Milch
- 3 Eier
Salz

Zubereitung:
1. Alles verrühren und 10 Minuten ruhen lassen.
2. In Butter ausbacken.

Tipp:
Schmeckt mit Apfelmus.`);
    expect(r).toEqual({
      title: 'Pfannkuchen',
      servings: 4,
      servingsUnit: null,
      minutes: 25,
      ingredients: ['# Für den Teig', '250 g Mehl', '500 ml Milch', '3 Eier', 'Salz'],
      steps: ['Alles verrühren und 10 Minuten ruhen lassen.', 'In Butter ausbacken.'],
    });
  });
  it('ohne Überschriften, englisch', () => {
    const r = parseRecipeText(`Quick pancakes
Serves 2
1 cup flour
1 cup milk
1 egg
Whisk everything until smooth and let it rest for five minutes.
Fry in butter.`);
    expect(r.servings).toBe(2);
    expect(r.ingredients).toEqual(['1 cup flour', '1 cup milk', '1 egg']);
    expect(r.steps).toHaveLength(2);
  });
  it('teilt einen langen Absatz, Leeres stürzt nicht ab', () => {
    const long = 'Den Teig kräftig durchkneten und ruhen lassen. '.repeat(10).trim();
    expect(splitSteps(long).length).toBeGreaterThan(2);
    expect(splitSteps(long).join(' ')).toBe(long);
    expect(parseRecipeText('').title).toBe('');
  });
});
