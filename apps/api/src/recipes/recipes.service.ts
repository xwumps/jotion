import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type Recipe } from '@jotion/db';
import {
  cookedSchema,
  createRecipeSchema,
  importRecipeSchema,
  markRecipeSchema,
  MAX_RECIPES,
  MEAL_SLOTS,
  updateRecipeSchema,
  type Nutrition,
  type RecipeCategory,
  type RecipeDetailDto,
  type RecipeDto,
  type RecipeSavedDto,
  type RecipeSummaryDto,
} from '@jotion/shared';
import sharp from 'sharp';
import { AppError, forbidden, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { LinkPreviewService } from '../content/link-preview.service';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../infra/prisma.service';
import { normalizeUrl } from '../library/library.service';
import { PermissionService } from '../permissions/permission.service';
import { recipesChanged, visibleRecipe } from './recipe-access';
import { extractRecipe } from './recipe-parser';

/** Breiter zeigt es keine Ansicht; Fotos vom Handy wären sonst viele MB groß */
const IMAGE_SIZE = 1600;

const withMarks = {
  marks: { select: { userId: true, favorite: true, rating: true } },
  createdBy: { select: { name: true } },
} satisfies Prisma.RecipeInclude;
type Row = Prisma.RecipeGetPayload<{ include: typeof withMarks }>;

/**
 * Rezepte gehören dem Workspace: Jedes Mitglied sieht und bearbeitet sie. Mit ownerId sieht ein
 * Rezept nur diese Person, für alle anderen (auch Owner) gibt es das nicht.
 */
@Injectable()
export class RecipesService {
  private readonly logger = new Logger('Recipes');

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly previews: LinkPreviewService,
    private readonly files: FilesService,
  ) {}

  async list(user: AuthUser, workspaceId: string): Promise<RecipeDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.recipe.findMany({
      where: { workspaceId, ...visibleRecipe(user.id) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: withMarks,
    });
    return rows.map((r) => toDto(user, r));
  }

  async summary(user: AuthUser, workspaceId: string, query: unknown): Promise<RecipeSummaryDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { day } = parse(cookedSchema, query);
    const [recipes, shopping, meals] = await Promise.all([
      this.prisma.client.recipe.count({ where: { workspaceId, ...visibleRecipe(user.id) } }),
      this.prisma.client.shoppingItem.count({ where: { workspaceId, doneAt: null } }),
      this.prisma.client.meal.findMany({
        where: {
          workspaceId,
          day: new Date(day),
          OR: [{ recipeId: null }, { recipe: visibleRecipe(user.id) }],
        },
        select: { slot: true, text: true, recipe: { select: { title: true } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const rank = (slot: string) => [...MEAL_SLOTS].reverse().findIndex((s) => s === slot);
    const first = meals.sort((a, b) => rank(a.slot) - rank(b.slot))[0];
    return { recipes, shopping, today: first?.recipe?.title ?? first?.text ?? null };
  }

  async create(user: AuthUser, workspaceId: string, body: unknown): Promise<RecipeDetailDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { private: own, nutrition, ...input } = parse(createRecipeSchema, body);
    await this.requireSpace(workspaceId);
    const row = await this.insert(user, {
      ...input,
      workspaceId,
      ownerId: own ? user.id : null,
      nutrition: nutrition ?? undefined,
    });
    return toDetail(user, row);
  }

  async import(user: AuthUser, workspaceId: string, body: unknown): Promise<RecipeSavedDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const input = parse(importRecipeSchema, body);
    const url = normalizeUrl(input.url);
    const known = await this.prisma.client.recipe.findFirst({
      where: { workspaceId, sourceUrl: url, ...visibleRecipe(user.id) },
      include: withMarks,
    });
    if (known) return { ...toDetail(user, known), existing: true };
    await this.requireSpace(workspaceId);
    const { preview, html, finalUrl } = await this.previews.page(user, url);
    if (!html) throw new AppError('bad_request', 'Die Seite ist nicht erreichbar');
    const found = extractRecipe(html, finalUrl);
    if (!found) throw new AppError('bad_request', 'Auf dieser Seite wurde kein Rezept gefunden');
    const { author, nutrition, image, ...data } = found;
    const site = preview.siteName ?? new URL(url).hostname.replace(/^www\./, '');
    const row = await this.insert(user, {
      ...data,
      nutrition: nutrition ?? undefined,
      image: await this.keepImage(user, workspaceId, image ?? preview.image),
      workspaceId,
      ownerId: input.private ? user.id : null,
      sourceUrl: url,
      sourceName: [author, site]
        .filter((x, i, all) => x && all.indexOf(x) === i)
        .join(', ')
        .slice(0, 200),
    });
    return { ...toDetail(user, row), existing: false };
  }

  async get(user: AuthUser, id: string): Promise<RecipeDetailDto> {
    return toDetail(user, await this.visible(user, id));
  }

  async update(user: AuthUser, id: string, body: unknown): Promise<RecipeDetailDto> {
    const { private: own, nutrition, ...patch } = parse(updateRecipeSchema, body);
    const old = await this.visible(user, id);
    const hide = own !== undefined && own !== (old.ownerId !== null);
    // Sonst könnte jeder den anderen ein gemeinsames Rezept wegnehmen
    if (hide && old.createdById !== user.id)
      throw forbidden('Das kann nur, wer das Rezept angelegt hat');
    const row = await this.prisma.client.$transaction(async (tx) => {
      const saved = await tx.recipe.update({
        where: { id },
        data: {
          ...patch,
          ...(nutrition === undefined ? {} : { nutrition: nutrition ?? Prisma.DbNull }),
          ...(hide ? { ownerId: own ? user.id : null } : {}),
        },
        include: withMarks,
      });
      await this.announce(tx, user, saved, hide);
      return saved;
    });
    return toDetail(user, row);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const old = await this.visible(user, id);
    await this.prisma.client.$transaction(async (tx) => {
      await tx.recipe.deleteMany({ where: { id } });
      await this.announce(tx, user, old);
    });
  }

  async mark(user: AuthUser, id: string, body: unknown): Promise<void> {
    const patch = parse(markRecipeSchema, body);
    const recipe = await this.visible(user, id);
    const key = { userId: user.id, recipeId: id };
    await this.prisma.client.$transaction(async (tx) => {
      await tx.recipeMark.upsert({
        where: { userId_recipeId: key },
        create: { ...key, ...patch },
        update: patch,
      });
      await this.announce(tx, user, recipe);
    });
  }

  /** Mehrmals am selben Tag zählt einmal */
  async cooked(user: AuthUser, id: string, body: unknown): Promise<RecipeDetailDto> {
    const day = new Date(parse(cookedSchema, body).day);
    const recipe = await this.visible(user, id);
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.recipe.updateMany({
        where: { id, OR: [{ lastCookedOn: null }, { lastCookedOn: { lt: day } }] },
        data: { lastCookedOn: day, cookedCount: { increment: 1 } },
      });
      if (count) await this.announce(tx, user, recipe);
    });
    return this.get(user, id);
  }

  private async insert(user: AuthUser, data: Prisma.RecipeUncheckedCreateInput): Promise<Row> {
    return this.prisma.client.$transaction(async (tx) => {
      const row = await tx.recipe.create({
        data: { ...data, createdById: user.id },
        include: withMarks,
      });
      await this.announce(tx, user, row);
      return row;
    });
  }

  /** all: auch die anderen, weil ein Rezept für sie verschwindet oder dazukommt */
  private async announce(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    recipe: Pick<Recipe, 'workspaceId' | 'ownerId'>,
    all = false,
  ): Promise<void> {
    const only = all ? null : recipe.ownerId;
    await recipesChanged(tx, recipe.workspaceId, user.id, 'recipes', only);
  }

  /** Eigene Kopie des Bildes; geht das nicht, bleibt die Adresse */
  private async keepImage(
    user: AuthUser,
    workspaceId: string,
    url: string | null,
  ): Promise<string | null> {
    if (!url) return null;
    const data = await this.previews.image(user, url);
    if (!data?.length) return url;
    try {
      const small = await sharp(data, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: IMAGE_SIZE, height: IMAGE_SIZE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      return (await this.files.uploadImage(user, workspaceId, small, 'rezept.webp')).url;
    } catch (err) {
      this.logger.debug(`Bild nicht übernommen: ${String(err)}`);
      return url;
    }
  }

  private async requireSpace(workspaceId: string): Promise<void> {
    if ((await this.prisma.client.recipe.count({ where: { workspaceId } })) >= MAX_RECIPES)
      throw new AppError('validation_failed', `Höchstens ${MAX_RECIPES} Rezepte`);
  }

  private async visible(user: AuthUser, id: string): Promise<Row> {
    const row = await this.prisma.client.recipe.findFirst({
      where: { id, ...visibleRecipe(user.id) },
      include: withMarks,
    });
    if (!row || !(await this.perms.memberRole(user.id, row.workspaceId))) throw notFound('Rezept');
    return row;
  }
}

function toDto(user: AuthUser, r: Row): RecipeDto {
  const own = r.marks.find((m) => m.userId === user.id);
  const stars = r.marks.flatMap((m) => m.rating ?? []);
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    image: r.image,
    sourceUrl: r.sourceUrl,
    sourceName: r.sourceName,
    category: r.category as RecipeCategory | null,
    tags: r.tags,
    servings: r.servings,
    servingsUnit: r.servingsUnit,
    prepMinutes: r.prepMinutes,
    totalMinutes: r.totalMinutes,
    ingredients: r.ingredients,
    private: r.ownerId !== null,
    mine: r.createdById === user.id,
    favorite: own?.favorite ?? false,
    rating: own?.rating ?? null,
    average: stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : null,
    ratings: stars.length,
    lastCookedOn: r.lastCookedOn?.toISOString().slice(0, 10) ?? null,
    cookedCount: r.cookedCount,
    createdAt: r.createdAt.toISOString(),
  };
}

const toDetail = (user: AuthUser, r: Row): RecipeDetailDto => ({
  ...toDto(user, r),
  steps: r.steps,
  nutrition: r.nutrition as Nutrition | null,
  note: r.note,
  createdBy: r.createdBy?.name ?? null,
});
