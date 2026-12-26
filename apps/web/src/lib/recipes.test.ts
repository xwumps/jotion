import type { RecipeDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import {
  commonIngredients,
  filterRecipes,
  groupLines,
  ideaOfTheDay,
  NO_RECIPE_FILTER,
  pantryMatches,
  stepIngredients,
} from './recipes';

const recipe = (title: string, ingredients: string[], extra: Partial<RecipeDto> = {}) =>
  ({
    id: title,
    title,
    ingredients,
    tags: [],
    category: 'main',
    favorite: false,
    totalMinutes: null,
    average: null,
    lastCookedOn: null,
    ...extra,
  }) as unknown as RecipeDto;
const all = [
  recipe('Omelett', ['3 Eier', '1 EL Butter', 'Salz'], { totalMinutes: 10, tags: ['Schnell'] }),
  recipe('Reispfanne', ['200 g Reis', '1 Zwiebel(n)', '250 g Kirschtomaten'], { favorite: true }),
  recipe('Kuchen', ['# Teig', '250 g Mehl', '2 Eier', '200 g Butter'], {
    category: 'baking',
    lastCookedOn: '2026-05-01',
  }),
];
const titles = (list: RecipeDto[]) => list.map((r) => r.title);

describe('Kochbuch', () => {
  it('sucht in Titel, Schlagworten und Zutaten', () => {
    const find = (text: string) => titles(filterRecipes(all, { ...NO_RECIPE_FILTER, text }));
    // Reis enthält die Buchstaben, aber kein Ei; im Titel genügt ein Wortteil
    expect(find('ei')).toEqual(['Omelett', 'Reispfanne', 'Kuchen']);
    expect(find('eier')).toEqual(['Omelett', 'Kuchen']);
    expect(find('tomate zwiebel')).toEqual(['Reispfanne']);
    expect(find('schnell')).toEqual(['Omelett']);
    expect(titles(filterRecipes(all, { ...NO_RECIPE_FILTER, category: 'baking' }))).toEqual([
      'Kuchen',
    ]);
    expect(titles(filterRecipes(all, { ...NO_RECIPE_FILTER, sort: 'time' }))[0]).toBe('Omelett');
    expect(titles(filterRecipes(all, { ...NO_RECIPE_FILTER, sort: 'forgotten' })).at(-1)).toBe(
      'Kuchen',
    );
  });
  it('zeigt, was sich mit dem Vorhandenen kochen lässt', () => {
    const [first, second] = pantryMatches(all, ['Ei', 'Butter']);
    expect(first).toMatchObject({ have: 2, total: 2, missing: [] });
    expect(second).toMatchObject({ have: 2, total: 3, missing: ['Mehl'] });
    expect(pantryMatches(all, ['Lachs'])).toEqual([]);
    expect(commonIngredients(all, 2)).toEqual(['Butter', 'Eier']);
  });
  it('gruppiert Zeilen und findet Zutaten im Schritt', () => {
    expect(groupLines(['a', '# Teig', 'b', 'c', '# Leer'])).toEqual([
      { title: null, lines: [{ text: 'a', index: 0 }] },
      {
        title: 'Teig',
        lines: [
          { text: 'b', index: 2 },
          { text: 'c', index: 3 },
        ],
      },
    ]);
    expect(stepIngredients('Die Eier mit dem Mehl verrühren.', all[2]!.ingredients)).toEqual([
      '250 g Mehl',
      '2 Eier',
    ]);
    const list = ['500 g Rinderhackfleisch', '1 EL Zucker', '50 g Puderzucker'];
    expect(stepIngredients('Hackfleisch anbraten.', list)).toEqual([list[0]]);
    expect(stepIngredients('Zucker einstreuen.', list)).toEqual([list[1]]);
  });
  it('Idee des Tages bleibt gleich und meidet Gekochtes', () => {
    expect(ideaOfTheDay(all, '2026-05-04')).toBe(ideaOfTheDay(all, '2026-05-04'));
    expect(ideaOfTheDay([], '2026-05-04')).toBeNull();
    expect(ideaOfTheDay([all[2]!], '2026-05-04')?.title).toBe('Kuchen');
  });
});
