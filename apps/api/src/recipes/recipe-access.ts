import type { Prisma } from '@jotion/db';
import { recordEvent } from '../events/outbox';

/** Was ein Mitglied im Kochbuch sieht: alles Gemeinsame und die eigenen Rezepte "nur für mich" */
export const visibleRecipe = (userId: string): Prisma.RecipeWhereInput => ({
  OR: [{ ownerId: null }, { ownerId: userId }],
});

export type RecipePart = 'recipes' | 'meals' | 'shopping';

/** Meldet anderen Browsern, welcher Teil sich geändert hat. Private Rezepte nur der Person selbst. */
export const recipesChanged = (
  tx: Prisma.TransactionClient,
  workspaceId: string,
  actorId: string,
  part: RecipePart,
  onlyUserId: string | null = null,
) =>
  recordEvent(tx, {
    workspaceId,
    type: 'recipes.changed',
    entityId: workspaceId,
    actorId,
    audienceUserId: onlyUserId,
    payload: { part },
  });
