import { Injectable } from '@nestjs/common';
import type { Prisma } from '@jotion/db';
import {
  addQuantity,
  addShoppingSchema,
  departmentOf,
  ingredientKey,
  MAX_SHOPPING_ITEMS,
  updateShoppingSchema,
  type Department,
  type Quantity,
  type ShoppingItemDto,
} from '@jotion/shared';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { recipesChanged, visibleRecipe } from './recipe-access';

const withDoneBy = { doneBy: { select: { name: true } } } satisfies Prisma.ShoppingItemInclude;
type Row = Prisma.ShoppingItemGetPayload<{ include: typeof withDoneBy }>;

const partsOf = (row: { parts: Prisma.JsonValue }) => row.parts as unknown as Quantity[];
const merge = (a: Quantity[], b: Quantity[]) => b.reduce(addQuantity, a);
const json = (parts: Quantity[]) => parts as unknown as Prisma.InputJsonValue;
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

/** Eine gemeinsame Einkaufsliste je Workspace. Dieselbe Ware steht höchstens einmal offen darauf. */
@Injectable()
export class ShoppingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  async list(user: AuthUser, workspaceId: string): Promise<ShoppingItemDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.shoppingItem.findMany({
      where: { workspaceId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: withDoneBy,
    });
    return this.toDtos(user, workspaceId, rows);
  }

  async add(user: AuthUser, workspaceId: string, body: unknown): Promise<ShoppingItemDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const { items } = parse(addShoppingSchema, body);
    const wanted = union(
      items.flatMap((i) => i.recipeIds ?? []),
      [],
    );
    const known = await this.prisma.client.recipe.count({
      where: { id: { in: wanted }, workspaceId, ...visibleRecipe(user.id) },
    });
    if (known !== wanted.length) throw notFound('Rezept');
    await this.write(user, workspaceId, async (tx) => {
      const open = new Map(
        (await tx.shoppingItem.findMany({ where: { workspaceId, doneAt: null } })).map((r) => [
          r.key,
          { id: r.id, parts: partsOf(r), recipeIds: r.recipeIds },
        ]),
      );
      for (const item of items) {
        const key = ingredientKey(item.name);
        const parts = merge([], item.parts ?? []);
        const recipeIds = union(item.recipeIds ?? [], []);
        const same = open.get(key);
        if (same) {
          same.parts = merge(same.parts, parts);
          same.recipeIds = union(same.recipeIds, recipeIds);
          await tx.shoppingItem.update({
            where: { id: same.id },
            data: { parts: json(same.parts), recipeIds: same.recipeIds },
          });
          continue;
        }
        const row = await tx.shoppingItem.create({
          data: {
            workspaceId,
            name: item.name,
            key,
            parts: json(parts),
            recipeIds,
            department: departmentOf(item.name),
          },
        });
        open.set(key, { id: row.id, parts, recipeIds });
      }
      if ((await tx.shoppingItem.count({ where: { workspaceId } })) > MAX_SHOPPING_ITEMS)
        throw new AppError('validation_failed', `Höchstens ${MAX_SHOPPING_ITEMS} Einträge`);
    });
    return this.list(user, workspaceId);
  }

  async update(user: AuthUser, id: string, body: unknown): Promise<ShoppingItemDto> {
    const { done, parts, ...patch } = parse(updateShoppingSchema, body);
    const { workspaceId } = await this.own(user, id);
    const row = await this.write(user, workspaceId, async (tx) => {
      const old = await tx.shoppingItem.findUnique({ where: { id } });
      if (!old) throw notFound('Eintrag');
      const key = patch.name ? ingredientKey(patch.name) : old.key;
      const open = done === undefined ? !old.doneAt : !done;
      const next = merge([], parts ?? partsOf(old));
      // Dieselbe Ware steht inzwischen noch einmal offen da: daraus wird ein Eintrag
      const same = open
        ? await tx.shoppingItem.findFirst({
            where: { workspaceId, key, doneAt: null, id: { not: id } },
          })
        : null;
      if (same) {
        await tx.shoppingItem.delete({ where: { id } });
        return tx.shoppingItem.update({
          where: { id: same.id },
          data: {
            parts: json(merge(partsOf(same), next)),
            recipeIds: union(same.recipeIds, old.recipeIds),
          },
          include: withDoneBy,
        });
      }
      return tx.shoppingItem.update({
        where: { id },
        data: {
          ...patch,
          key,
          parts: json(next),
          ...(patch.name && key !== old.key && !patch.department
            ? { department: departmentOf(patch.name) }
            : {}),
          ...(done === undefined || done === !!old.doneAt
            ? {}
            : { doneAt: done ? new Date() : null, doneById: done ? user.id : null }),
        },
        include: withDoneBy,
      });
    });
    return (await this.toDtos(user, workspaceId, [row]))[0]!;
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const { workspaceId } = await this.own(user, id);
    await this.write(user, workspaceId, (tx) => tx.shoppingItem.deleteMany({ where: { id } }));
  }

  async clearDone(user: AuthUser, workspaceId: string): Promise<void> {
    await this.perms.requireMember(user.id, workspaceId);
    await this.write(user, workspaceId, (tx) =>
      tx.shoppingItem.deleteMany({ where: { workspaceId, doneAt: { not: null } } }),
    );
  }

  /** Nacheinander je Workspace, damit gleichzeitiges Eintragen keine Menge verliert */
  private write<T>(
    user: AuthUser,
    workspaceId: string,
    change: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.client.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`shopping:${workspaceId}`}, 0))`;
        const result = await change(tx);
        await recipesChanged(tx, workspaceId, user.id, 'shopping');
        return result;
      },
      { timeout: 15_000 },
    );
  }

  private async own(user: AuthUser, id: string) {
    const row = await this.prisma.client.shoppingItem.findUnique({
      where: { id },
      select: { workspaceId: true },
    });
    if (!row || !(await this.perms.memberRole(user.id, row.workspaceId))) throw notFound('Eintrag');
    return row;
  }

  /** Titel nur von Rezepten, die der Fragende sehen darf */
  private async toDtos(
    user: AuthUser,
    workspaceId: string,
    rows: Row[],
  ): Promise<ShoppingItemDto[]> {
    const ids = union(
      rows.flatMap((r) => r.recipeIds),
      [],
    );
    const recipes = ids.length
      ? await this.prisma.client.recipe.findMany({
          where: { id: { in: ids }, workspaceId, ...visibleRecipe(user.id) },
          select: { id: true, title: true },
        })
      : [];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      parts: partsOf(r),
      department: r.department as Department,
      done: !!r.doneAt,
      doneBy: r.doneBy?.name ?? null,
      recipes: recipes.filter((x) => r.recipeIds.includes(x.id)),
    }));
  }
}
