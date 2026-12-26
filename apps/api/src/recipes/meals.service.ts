import { Injectable } from '@nestjs/common';
import type { Prisma } from '@jotion/db';
import {
  createMealSchema,
  MAX_MEALS_PER_SLOT,
  mealRangeSchema,
  updateMealSchema,
  type MealDto,
  type MealSlot,
} from '@jotion/shared';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { recipesChanged, visibleRecipe } from './recipe-access';

const withRecipe = {
  recipe: { select: { title: true, image: true, servings: true, ownerId: true } },
} satisfies Prisma.MealInclude;
type Row = Prisma.MealGetPayload<{ include: typeof withRecipe }>;

/** Essensplan des Workspace. Einträge mit einem fremden Rezept "nur für mich" gibt es für andere nicht. */
@Injectable()
export class MealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  async list(user: AuthUser, workspaceId: string, query: unknown): Promise<MealDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const { from, to } = parse(mealRangeSchema, query);
    const rows = await this.prisma.client.meal.findMany({
      where: {
        workspaceId,
        day: { gte: new Date(from), lte: new Date(to) },
        ...visibleMeal(user.id),
      },
      orderBy: [{ day: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      include: withRecipe,
    });
    return rows.map(toDto);
  }

  async create(user: AuthUser, workspaceId: string, body: unknown): Promise<MealDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { meal, day, slot, servings } = parse(createMealSchema, body);
    const recipe =
      'recipeId' in meal
        ? await this.prisma.client.recipe.findFirst({
            where: { id: meal.recipeId, workspaceId, ...visibleRecipe(user.id) },
          })
        : null;
    if ('recipeId' in meal && !recipe) throw notFound('Rezept');
    const row = await this.prisma.client.$transaction(async (tx) => {
      await this.requireSpace(tx, workspaceId, day, slot);
      const created = await tx.meal.create({
        data: {
          workspaceId,
          day: new Date(day),
          slot,
          recipeId: recipe?.id ?? null,
          text: 'text' in meal ? meal.text : null,
          servings: recipe ? (servings ?? recipe.servings) : null,
        },
        include: withRecipe,
      });
      await recipesChanged(tx, workspaceId, user.id, 'meals', recipe?.ownerId);
      return created;
    });
    return toDto(row);
  }

  async update(user: AuthUser, id: string, body: unknown): Promise<MealDto> {
    const { day, ...patch } = parse(updateMealSchema, body);
    const old = await this.visible(user, id);
    const row = await this.prisma.client.$transaction(async (tx) => {
      const target = day ?? old.day.toISOString().slice(0, 10);
      const slot = patch.slot ?? old.slot;
      if (slot !== old.slot || target !== old.day.toISOString().slice(0, 10))
        await this.requireSpace(tx, old.workspaceId, target, slot);
      const saved = await tx.meal.update({
        where: { id },
        data: { ...patch, ...(day ? { day: new Date(day) } : {}) },
        include: withRecipe,
      });
      await recipesChanged(tx, old.workspaceId, user.id, 'meals', old.recipe?.ownerId);
      return saved;
    });
    return toDto(row);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const old = await this.visible(user, id);
    await this.prisma.client.$transaction(async (tx) => {
      await tx.meal.deleteMany({ where: { id } });
      await recipesChanged(tx, old.workspaceId, user.id, 'meals', old.recipe?.ownerId);
    });
  }

  private async requireSpace(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    day: string,
    slot: string,
  ): Promise<void> {
    const count = await tx.meal.count({ where: { workspaceId, day: new Date(day), slot } });
    if (count >= MAX_MEALS_PER_SLOT)
      throw new AppError(
        'validation_failed',
        `Höchstens ${MAX_MEALS_PER_SLOT} Gerichte je Mahlzeit`,
      );
  }

  private async visible(user: AuthUser, id: string): Promise<Row> {
    const row = await this.prisma.client.meal.findFirst({
      where: { id, ...visibleMeal(user.id) },
      include: withRecipe,
    });
    if (!row || !(await this.perms.memberRole(user.id, row.workspaceId))) throw notFound('Eintrag');
    return row;
  }
}

const visibleMeal = (userId: string): Prisma.MealWhereInput => ({
  OR: [{ recipeId: null }, { recipe: visibleRecipe(userId) }],
});

const toDto = (m: Row): MealDto => ({
  id: m.id,
  day: m.day.toISOString().slice(0, 10),
  slot: m.slot as MealSlot,
  recipeId: m.recipeId,
  title: m.recipe?.title ?? m.text ?? '',
  image: m.recipe?.image ?? null,
  servings: m.servings,
  private: !!m.recipe?.ownerId,
});
