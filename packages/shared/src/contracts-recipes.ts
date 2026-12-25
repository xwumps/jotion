/** Kochbuch eines Workspace: Rezepte, Essensplan und gemeinsame Einkaufsliste. */
import { z } from 'zod';
import { DEPARTMENTS, UNIT_IDS, type Department, type Quantity } from './recipes';

export const RECIPE_CATEGORIES = [
  'main',
  'breakfast',
  'soup',
  'salad',
  'side',
  'snack',
  'baking',
  'dessert',
  'drink',
] as const;
export type RecipeCategory = (typeof RECIPE_CATEGORIES)[number];
export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
/** Angaben je Portion, in der Reihenfolge der Anzeige */
export const NUTRITION_KEYS = [
  'calories',
  'protein',
  'carbs',
  'fat',
  'fiber',
  'sugar',
  'salt',
] as const;
export type Nutrition = Partial<Record<(typeof NUTRITION_KEYS)[number], string>>;

export const MAX_RECIPES = 3000;
export const MAX_SHOPPING_ITEMS = 500;
/** So viele Einträge passen in eine Mahlzeit */
export const MAX_MEALS_PER_SLOT = 10;
export const MAX_PLAN_DAYS = 42;

const line = z.string().trim().min(1).max(2000);
const minutes = z.number().int().min(1).max(20_160).nullable();
const tags = z
  .array(z.string().trim().max(41))
  .max(20)
  .transform((list) => {
    const seen = new Map<string, string>();
    for (const raw of list) {
      const tag = raw.replace(/^#+/, '').trim();
      if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    }
    return [...seen.values()];
  });
/** Hochgeladene Datei oder fremde Adresse */
const image = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => {
    if (/^\/api\/files\/[0-9a-f-]{36}$/.test(v)) return true;
    try {
      const u = new URL(v);
      return /^https?:$/.test(u.protocol) && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'Nur Adressen mit http oder https');
const servings = z.number().int().min(1).max(200);

const recipeFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable(),
  image: image.nullable(),
  category: z.enum(RECIPE_CATEGORIES).nullable(),
  tags,
  servings: servings.nullable(),
  /** Eigener Name der Portionen, z. B. Muffins */
  servingsUnit: z.string().trim().max(40).nullable(),
  prepMinutes: minutes,
  totalMinutes: minutes,
  ingredients: z.array(line.max(300)).max(150),
  steps: z.array(line).max(100),
  nutrition: z.partialRecord(z.enum(NUTRITION_KEYS), z.string().trim().min(1).max(40)).nullable(),
  note: z.string().max(10_000),
  /** Nur für die Person sichtbar, die das Rezept angelegt hat */
  private: z.boolean(),
};
export const createRecipeSchema = z
  .object(recipeFields)
  .partial()
  .extend({ title: recipeFields.title })
  .strict();
export type CreateRecipeInput = z.input<typeof createRecipeSchema>;
export const updateRecipeSchema = z.object(recipeFields).partial().strict();
export type UpdateRecipeInput = z.input<typeof updateRecipeSchema>;

export const importRecipeSchema = z
  .object({
    /** Auch ohne https:// davor */
    url: z.string().trim().min(3).max(2048),
    private: z.boolean().optional(),
  })
  .strict();
/** Persönlich: eigener Favorit, eigene Sterne */
export const markRecipeSchema = z
  .object({ favorite: z.boolean(), rating: z.number().int().min(1).max(5).nullable() })
  .partial()
  .strict();
export type MarkRecipeInput = z.input<typeof markRecipeSchema>;
export const cookedSchema = z.object({ day: z.iso.date() }).strict();

export interface RecipeDto {
  id: string;
  title: string;
  description: string | null;
  image: string | null;
  sourceUrl: string | null;
  sourceName: string | null;
  category: RecipeCategory | null;
  tags: string[];
  servings: number | null;
  servingsUnit: string | null;
  prepMinutes: number | null;
  totalMinutes: number | null;
  /** Zeilen wie eingegeben, "# " davor für Überschriften */
  ingredients: string[];
  private: boolean;
  /** Vom Fragenden angelegt; nur dann lässt sich "nur für mich" umschalten */
  mine: boolean;
  favorite: boolean;
  /** Eigene Sterne */
  rating: number | null;
  /** Durchschnitt aller, die bewertet haben */
  average: number | null;
  ratings: number;
  lastCookedOn: string | null;
  cookedCount: number;
  createdAt: string;
}
export interface RecipeDetailDto extends RecipeDto {
  steps: string[];
  nutrition: Nutrition | null;
  note: string;
  createdBy: string | null;
}
/** existing: Diese Adresse lag schon im Kochbuch */
export interface RecipeSavedDto extends RecipeDetailDto {
  existing: boolean;
}
export interface RecipeSummaryDto {
  recipes: number;
  /** Offene Einkäufe */
  shopping: number;
  /** Was heute auf dem Plan steht, das Abendessen zuerst */
  today: string | null;
}

const meal = z.union([
  z.object({ recipeId: z.uuid() }).strict(),
  z.object({ text: z.string().trim().min(1).max(200) }).strict(),
]);
const place = { day: z.iso.date(), slot: z.enum(MEAL_SLOTS) };
export const createMealSchema = z
  .object({ ...place, meal, servings: servings.optional() })
  .strict();
export type CreateMealInput = z.input<typeof createMealSchema>;
export const updateMealSchema = z
  .object({ ...place, servings })
  .partial()
  .strict();
export type UpdateMealInput = z.input<typeof updateMealSchema>;
export const mealRangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .strict()
  .refine(
    (v) => v.to >= v.from && Date.parse(v.to) - Date.parse(v.from) < MAX_PLAN_DAYS * 86_400_000,
    `Höchstens ${MAX_PLAN_DAYS} Tage`,
  );

export interface MealDto {
  id: string;
  day: string;
  slot: MealSlot;
  /** null bei einem freien Eintrag */
  recipeId: string | null;
  title: string;
  image: string | null;
  servings: number | null;
  /** Hängt an einem Rezept "nur für mich": sonst sieht den Eintrag niemand */
  private: boolean;
}

const amount = z
  .object({ amount: z.number().positive().max(1_000_000), unit: z.enum(UNIT_IDS).nullable() })
  .strict();
export const addShoppingSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(200),
            parts: z.array(amount).max(6).optional(),
            recipeIds: z.array(z.uuid()).max(50).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
export type AddShoppingInput = z.input<typeof addShoppingSchema>;
export const updateShoppingSchema = z
  .object({
    done: z.boolean(),
    name: z.string().trim().min(1).max(200),
    parts: z.array(amount).max(6),
    department: z.enum(DEPARTMENTS),
  })
  .partial()
  .strict();
export type UpdateShoppingInput = z.input<typeof updateShoppingSchema>;

export interface ShoppingItemDto {
  id: string;
  name: string;
  parts: Quantity[];
  department: Department;
  done: boolean;
  doneBy: string | null;
  /** Rezepte, für die es gebraucht wird; "nur für mich" sehen andere nicht */
  recipes: { id: string; title: string }[];
}
