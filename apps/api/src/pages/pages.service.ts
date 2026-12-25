import { Injectable } from '@nestjs/common';
import { Prisma, type Page } from '@jotion/db';
import type {
  BreadcrumbDto,
  FavoriteDto,
  JournalNavDto,
  PageCover,
  PageDto,
  PageIcon,
  PageSettings,
  PageSummaryDto,
  PageTreeNodeDto,
  RecentPageDto,
  SearchResultDto,
  BacklinkDto,
  TrashItemDto,
  createPageSchema,
  movePageSchema,
  reorderFavoriteSchema,
  updatePageSchema,
} from '@jotion/shared';
import { keyBetween, type SyncedBlockInfoDto } from '@jotion/shared';
import type { z } from 'zod';
import { AppError, forbidden, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { recordEvent } from '../events/outbox';
import { PrismaService } from '../infra/prisma.service';
import { CollabService } from '../collab/collab.service';
import { atLeast, PermissionService } from '../permissions/permission.service';
import { computePosition } from './positions';
import {
  assertMovable,
  assertPageParent,
  assertRestorable,
  wantsSubpageBlock,
} from '../databases/page-rules';

type Tx = Prisma.TransactionClient;

interface NodeRow {
  id: string;
  parent_id: string | null;
  position: string;
  title: string;
  icon: PageIcon | null;
  scope: 'PRIVATE' | 'TEAM';
  has_children: boolean;
  edited_at?: Date | null;
}

/** Seiten und Datenbanken (wie in Notion auch eingebettete unter ihrer Seite), keine Zeilen */
const inTree = (alias: string) => {
  const a = Prisma.raw(alias);
  return Prisma.sql`${a}.kind IN ('PAGE', 'DATABASE')`;
};

// Datenbankzeilen erscheinen nicht im Seitenbaum
const VISIBLE_CHILDREN = Prisma.sql`c.deleted_at IS NULL AND c.archived_at IS NULL AND ${inTree('c')}`;

/** Sichtbarkeit einer Seite (Alias) als SQL-Bedingung */
type Visible = (alias: string) => Prisma.Sql;

/** Hat die Seite (Alias p) Unterseiten, die der Nutzer sieht? */
const hasVisibleChildren = (visible: Visible) =>
  Prisma.sql`EXISTS (SELECT 1 FROM pages c WHERE c.parent_id = p.id AND ${VISIBLE_CHILDREN} AND ${visible('c')})`;

@Injectable()
export class PagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly collab: CollabService,
  ) {}

  // ---------------------------------------------------------------- Baum

  /**
   * Sichtbarkeit für Baum-Abfragen. Ohne Freigabe-Angaben im Workspace ergibt die Rechtefunktion
   * genau "Team-Seite oder eigene Seite"; dann reicht diese Bedingung ohne Funktionsaufruf je Zeile.
   */
  private async visibility(userId: string, workspaceId: string): Promise<Visible> {
    const any = await this.prisma.client.pagePermission.findFirst({
      where: { workspaceId },
      select: { id: true },
    });
    if (any) return (alias) => PermissionService.visibleSql(userId, alias);
    return (alias) => {
      const a = Prisma.raw(alias);
      return Prisma.sql`(${a}.scope = 'TEAM' OR ${a}.owner_id = ${userId}::uuid)`;
    };
  }

  async sidebar(
    user: AuthUser,
    workspaceId: string,
  ): Promise<{ private: PageTreeNodeDto[]; team: PageTreeNodeDto[]; shared: PageTreeNodeDto[] }> {
    await this.perms.requireMember(user.id, workspaceId);
    const visible = await this.visibility(user.id, workspaceId);
    const rows = await this.prisma.client.$queryRaw<NodeRow[]>`
      SELECT p.id::text, NULL::text AS parent_id, p.position, p.title, p.icon, p.scope::text AS scope, p.last_edited_at AS edited_at,
             ${hasVisibleChildren(visible)} AS has_children
        FROM pages p
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.parent_id IS NULL
         AND p.deleted_at IS NULL AND p.archived_at IS NULL
         AND (p.scope = 'TEAM' OR p.owner_id = ${user.id}::uuid)
         AND ${visible('p')}
       ORDER BY p.position, p.id`;
    const nodes = rows.map(toNode);
    return {
      private: nodes.filter((n) => n.scope === 'PRIVATE'),
      team: nodes.filter((n) => n.scope === 'TEAM'),
      shared: await this.sharedWithMe(user, workspaceId),
    };
  }

  /**
   * Phase 10: "Mit mir geteilt": sichtbare Seiten, deren Elternseite der Nutzer nicht sieht, sowie
   * fremde private Seiten auf oberster Ebene. Ohne Freigabe-Angaben im Workspace gibt es keine.
   */
  private async sharedWithMe(user: AuthUser, workspaceId: string): Promise<PageTreeNodeDto[]> {
    const any = await this.prisma.client.pagePermission.findFirst({
      where: { workspaceId, level: { not: 'none' } },
      select: { id: true },
    });
    if (!any) return [];
    const rows = await this.prisma.client.$queryRaw<NodeRow[]>`
      SELECT p.id::text, NULL::text AS parent_id, p.position, p.title, p.icon, p.scope::text AS scope, p.last_edited_at AS edited_at,
             ${hasVisibleChildren((a) => PermissionService.visibleSql(user.id, a))} AS has_children
        FROM pages p LEFT JOIN pages q ON q.id = p.parent_id
       WHERE p.workspace_id = ${workspaceId}::uuid
         AND p.deleted_at IS NULL AND p.archived_at IS NULL AND ${inTree('p')}
         AND NOT (p.scope = 'PRIVATE' AND p.owner_id = ${user.id}::uuid)
         AND (CASE WHEN q.id IS NULL THEN p.scope = 'PRIVATE'
                   ELSE NOT ${PermissionService.visibleSql(user.id, 'q')} END)
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.title, p.id
       LIMIT 200`;
    return rows.map(toNode);
  }

  async children(user: AuthUser, pageId: string): Promise<PageTreeNodeDto[]> {
    const { page } = await this.perms.requirePage(user.id, pageId);
    const visible = await this.visibility(user.id, page.workspaceId);
    const rows = await this.prisma.client.$queryRaw<NodeRow[]>`
      SELECT p.id::text, p.parent_id::text, p.position, p.title, p.icon, p.scope::text AS scope, p.last_edited_at AS edited_at,
             ${hasVisibleChildren(visible)} AS has_children
        FROM pages p
       WHERE p.parent_id = ${pageId}::uuid AND p.deleted_at IS NULL AND p.archived_at IS NULL AND ${inTree('p')}
         AND ${visible('p')}
       ORDER BY p.position, p.id`;
    return rows.map(toNode);
  }

  // ---------------------------------------------------------------- Synced Blocks (Phase 10)

  /** Legt die Inhaltsseite eines neuen Synced Blocks unter der Seite an. */
  async createSyncedBlock(user: AuthUser, pageId: string): Promise<SyncedBlockInfoDto> {
    const { page } = await this.perms.requireEditablePage(user.id, pageId);
    if (page.kind !== 'PAGE' && page.kind !== 'DATABASE_ROW')
      throw new AppError('bad_request', 'Synced Blocks nur in Seiten und Zeilen');
    const created = await this.prisma.client.$transaction(async (tx) => {
      const position = await computePosition(
        tx,
        {
          workspaceId: page.workspaceId,
          parentId: page.id,
          scope: page.scope,
          ownerId: page.ownerId,
        },
        {},
      );
      return tx.page.create({
        data: {
          workspaceId: page.workspaceId,
          parentId: page.id,
          kind: 'SYNCED_BLOCK',
          position,
          title: '',
          scope: page.scope,
          ownerId: page.ownerId,
          createdById: user.id,
          lastEditedById: user.id,
        },
      });
    });
    return { pageId: created.id, originId: page.id, originTitle: page.title, canEdit: true };
  }

  async syncedInfo(user: AuthUser, syncedId: string): Promise<SyncedBlockInfoDto> {
    const { page, level } = await this.perms.requirePage(user.id, syncedId);
    if (page.kind !== 'SYNCED_BLOCK' || !page.parentId) throw notFound('Synced Block');
    const origin = await this.prisma.client.page.findUnique({ where: { id: page.parentId } });
    return {
      pageId: page.id,
      originId: page.parentId,
      originTitle: origin?.title ?? '',
      canEdit: atLeast(level, 'edit'),
    };
  }

  // ---------------------------------------------------------------- Lesen

  async get(user: AuthUser, pageId: string): Promise<PageDto> {
    const { page } = await this.perms.requirePage(user.id, pageId, { includeTrashed: true });
    if (!page.deletedAt) {
      await this.prisma.client.pageVisit.upsert({
        where: { userId_pageId: { userId: user.id, pageId } },
        create: { userId: user.id, pageId },
        update: { visitedAt: new Date(), count: { increment: 1 } },
      });
    }
    return this.toDto(user, page);
  }

  /** Pfad über der Seite; Elternseiten ohne Lesezugriff werden ausgelassen (Phase 10). */
  async breadcrumbs(userId: string, pageId: string): Promise<BreadcrumbDto[]> {
    return this.prisma.client.$queryRaw<BreadcrumbDto[]>`
      SELECT a.id::text, a.title, a.icon FROM pages a
       WHERE a.path @> (SELECT path FROM pages WHERE id = ${pageId}::uuid) AND a.id <> ${pageId}::uuid
         AND ${PermissionService.visibleSql(userId, 'a')}
       ORDER BY nlevel(a.path)`;
  }

  // ---------------------------------------------------------------- Schreiben

  async create(
    user: AuthUser,
    workspaceId: string,
    input: z.output<typeof createPageSchema>,
    /** Einstellungen, die nur der Server vergibt (z. B. Whiteboard) */
    settings: PageSettings = {},
  ): Promise<PageDto> {
    // 1.3.8: Gäste legen nur Unterseiten an (Bearbeiten-Recht auf die Elternseite prüft unten)
    await this.perms.requireMember(user.id, workspaceId, { guests: !!input.parentId });
    let parent: Page | null = null;
    if (input.parentId) {
      parent = (await this.perms.requireEditablePage(user.id, input.parentId)).page;
      if (parent.workspaceId !== workspaceId) throw notFound('Seite');
      assertPageParent(parent);
    }
    if (input.icon?.type === 'file') await this.assertFile(workspaceId, input.icon.fileId);
    const scope = parent ? parent.scope : (input.scope ?? 'PRIVATE');
    const ownerId = parent ? parent.ownerId : user.id;

    const page = await this.prisma.client.$transaction(async (tx) => {
      const position = await computePosition(
        tx,
        { workspaceId, parentId: parent?.id ?? null, scope, ownerId },
        { afterId: input.afterId, beforeId: input.beforeId },
      );
      const created = await tx.page.create({
        data: {
          workspaceId,
          parentId: parent?.id ?? null,
          position,
          title: input.title ?? '',
          icon: input.icon ?? undefined,
          settings,
          scope,
          ownerId,
          createdById: user.id,
          lastEditedById: user.id,
        },
      });
      await this.event(tx, created, 'page.created', user.id, { parentId: created.parentId });
      return created;
    });
    if (parent && input.insertBlock) await this.collab.addSubpageBlock(parent.id, page.id);
    return this.toDto(user, page);
  }

  async update(
    user: AuthUser,
    pageId: string,
    input: z.output<typeof updatePageSchema>,
  ): Promise<PageDto> {
    const { page, level } = await this.perms.requireEditablePage(user.id, pageId);
    const settings = (page.settings ?? {}) as PageSettings;
    // 1.3.9: Sperren und Entsperren nur mit vollen Rechten
    if (
      input.settings?.locked !== undefined &&
      input.settings.locked !== Boolean(settings.locked) &&
      !atLeast(level, 'full')
    )
      throw forbidden('Sperren und Entsperren nur mit vollen Rechten');
    const touchesContent =
      input.title !== undefined || input.icon !== undefined || input.cover !== undefined;
    const unlocking = input.settings?.locked === false;
    if (settings.locked && touchesContent && !unlocking) throw forbidden('Seite ist gesperrt');
    if (input.icon?.type === 'file') await this.assertFile(page.workspaceId, input.icon.fileId);
    if (input.cover?.type === 'file') await this.assertFile(page.workspaceId, input.cover.fileId);

    const updated = await this.prisma.client.$transaction(async (tx) => {
      const u = await tx.page.update({
        where: { id: pageId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.icon !== undefined ? { icon: input.icon ?? Prisma.DbNull } : {}),
          ...(input.cover !== undefined ? { cover: input.cover ?? Prisma.DbNull } : {}),
          ...(input.settings ? { settings: { ...settings, ...input.settings } } : {}),
          lastEditedById: user.id,
          lastEditedAt: new Date(),
        },
      });
      await this.event(tx, u, 'page.updated', user.id, {
        title: u.title,
        icon: u.icon as Prisma.InputJsonValue,
      });
      return u;
    });
    // Sperre wirkt sofort auch auf offene Editoren
    if (
      input.settings?.locked !== undefined &&
      input.settings.locked !== Boolean(settings.locked)
    ) {
      this.collab.revalidate(pageId);
    }
    return this.toDto(user, updated);
  }

  async move(
    user: AuthUser,
    pageId: string,
    input: z.output<typeof movePageSchema>,
  ): Promise<PageDto> {
    const access = await this.perms.requireEditablePage(user.id, pageId);
    const { page } = access;
    assertMovable(page);
    let parent: Page | null = null;
    if (input.parentId) {
      parent = (await this.perms.requireEditablePage(user.id, input.parentId)).page;
      assertPageParent(parent);
      if (parent.workspaceId !== page.workspaceId)
        throw new AppError('bad_request', 'Verschieben in andere Workspaces folgt später');
    }
    const targetParentId = input.parentId === undefined ? page.parentId : input.parentId;
    if (input.parentId === undefined && page.parentId) {
      parent = (await this.perms.requireEditablePage(user.id, page.parentId)).page;
    }
    const scope = parent ? parent.scope : (input.scope ?? page.scope);
    // Teamseite privat machen verbirgt sie vor allen anderen: nur Ersteller oder Workspace-Owner
    if (
      page.scope === 'TEAM' &&
      scope === 'PRIVATE' &&
      !this.perms.canDeletePermanently(user.id, access.role, page)
    ) {
      throw forbidden('Nur der Ersteller oder ein Owner kann eine Teamseite privat machen');
    }
    const ownerId = parent
      ? parent.ownerId
      : scope === 'PRIVATE'
        ? page.scope === 'PRIVATE'
          ? page.ownerId
          : user.id
        : page.ownerId;
    // Phase 10: Bereichswechsel ändert, wer die Seite sieht: nur mit vollen Rechten
    if ((scope !== page.scope || ownerId !== page.ownerId) && !atLeast(access.level, 'full'))
      throw forbidden('Zum Verschieben in einen anderen Bereich sind volle Rechte nötig');

    const moved = await this.prisma.client.$transaction(async (tx) => {
      const position = await computePosition(
        tx,
        { workspaceId: page.workspaceId, parentId: targetParentId, scope, ownerId },
        { afterId: input.afterId, beforeId: input.beforeId, excludeId: page.id },
      );
      const u = await tx.page.update({
        where: { id: pageId },
        data: {
          parentId: targetParentId,
          position,
          ...(targetParentId ? {} : { scope, ownerId }),
          lastEditedById: user.id,
          lastEditedAt: new Date(),
        },
      });
      // Bei Wechsel zwischen privat und Team alle informieren, sonst nur den Owner
      const audienceUserId = page.scope === 'PRIVATE' && u.scope === 'PRIVATE' ? u.ownerId : null;
      await recordEvent(tx, {
        workspaceId: u.workspaceId,
        type: 'page.moved',
        entityId: u.id,
        actorId: user.id,
        audienceUserId,
        payload: { fromParentId: page.parentId, toParentId: u.parentId },
      });
      return u;
    });
    if (page.parentId !== moved.parentId) {
      if (page.parentId) await this.collab.removeSubpageBlock(page.parentId, page.id);
      if (moved.parentId && (await wantsSubpageBlock(this.prisma.client, moved)))
        await this.collab.addSubpageBlock(moved.parentId, page.id);
    }
    // Sichtbarkeit des Teilbaums kann sich geändert haben
    if (page.scope !== moved.scope || page.ownerId !== moved.ownerId) this.collab.revalidate();
    return this.toDto(user, moved);
  }

  async setArchived(user: AuthUser, pageId: string, archived: boolean): Promise<PageDto> {
    const { page } = await this.perms.requireEditablePage(user.id, pageId);
    const u = await this.prisma.client.$transaction(async (tx) => {
      const u = await tx.page.update({
        where: { id: page.id },
        data: { archivedAt: archived ? new Date() : null },
      });
      await this.event(tx, u, 'page.archived', user.id, { archived, parentId: u.parentId });
      return u;
    });
    return this.toDto(user, u);
  }

  /** In den Papierkorb: die Seite samt Teilbaum, als Einheit wiederherstellbar. */
  async trash(user: AuthUser, pageId: string): Promise<void> {
    const { page } = await this.perms.requireEditablePage(user.id, pageId);
    // 1.3.9: Gesperrte Seiten (auch darunter) erst entsperren, dann löschen
    const [locked] = await this.prisma.client.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pages
       WHERE path <@ (SELECT path FROM pages WHERE id = ${page.id}::uuid)
         AND deleted_at IS NULL AND settings->>'locked' = 'true'`;
    if (locked && locked.n > 0)
      throw forbidden(
        (page.settings as PageSettings | null)?.locked
          ? 'Gesperrte Seiten lassen sich nicht löschen'
          : 'Enthält gesperrte Seiten oder Datenbanken',
      );
    await this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE pages SET deleted_at = now(), deleted_by_id = ${user.id}::uuid, trash_root_id = ${page.id}::uuid
         WHERE path <@ (SELECT path FROM pages WHERE id = ${page.id}::uuid) AND deleted_at IS NULL`;
      await this.event(tx, page, 'page.trashed', user.id, { parentId: page.parentId });
    });
    if (page.parentId && page.kind !== 'DATABASE_ROW')
      await this.collab.removeSubpageBlock(page.parentId, page.id);
    // Seiten im Papierkorb sind schreibgeschützt: offene Editoren neu verbinden lassen
    this.collab.revalidate();
  }

  async restore(user: AuthUser, pageId: string): Promise<PageDto> {
    const { page } = await this.perms.requirePage(user.id, pageId, {
      includeTrashed: true,
      level: 'edit',
    });
    if (!page.deletedAt) throw new AppError('conflict', 'Seite ist nicht im Papierkorb');
    if (page.trashRootId !== page.id)
      throw new AppError(
        'bad_request',
        'Bitte die übergeordnete Seite im Papierkorb wiederherstellen',
      );

    const restored = await this.prisma.client.$transaction(async (tx) => {
      const parent = page.parentId
        ? await tx.page.findUnique({ where: { id: page.parentId } })
        : null;
      assertRestorable(page, parent);
      // Elternseite selbst gelöscht: als Wurzelseite im ursprünglichen Bereich wiederherstellen
      if (parent?.deletedAt) {
        const position = await computePosition(
          tx,
          {
            workspaceId: page.workspaceId,
            parentId: null,
            scope: page.scope,
            ownerId: page.ownerId,
          },
          { excludeId: page.id },
        );
        await tx.page.update({
          where: { id: page.id },
          data: { parentId: null, position, scope: page.scope, ownerId: page.ownerId },
        });
      }
      await tx.$executeRaw`
        UPDATE pages SET deleted_at = NULL, deleted_by_id = NULL, trash_root_id = NULL
         WHERE trash_root_id = ${page.id}::uuid`;
      const u = await tx.page.findUniqueOrThrow({ where: { id: page.id } });
      await this.event(tx, u, 'page.restored', user.id, { parentId: u.parentId });
      return u;
    });
    if (restored.parentId && (await wantsSubpageBlock(this.prisma.client, restored)))
      await this.collab.addSubpageBlock(restored.parentId, restored.id);
    this.collab.revalidate();
    return this.toDto(user, restored);
  }

  async deletePermanently(user: AuthUser, pageId: string): Promise<void> {
    const { page, role } = await this.perms.requirePage(user.id, pageId, {
      includeTrashed: true,
      level: 'full',
    });
    if (!page.deletedAt)
      throw new AppError('conflict', 'Nur Seiten im Papierkorb können endgültig gelöscht werden');
    if (!this.perms.canDeletePermanently(user.id, role, page))
      throw forbidden('Nur Ersteller oder Owner können endgültig löschen');
    await this.prisma.client.$transaction(async (tx) => {
      await this.event(tx, page, 'page.deleted', user.id, {});
      await tx.page.delete({ where: { id: page.id } });
    });
    this.collab.revalidate();
  }

  // ---------------------------------------------------------------- Suche & Verweise

  /** Kompakte Infos für Seitenverweise im Editor. Zählt nicht als Besuch. */
  async summary(user: AuthUser, pageId: string): Promise<PageSummaryDto> {
    const { page } = await this.perms.requirePage(user.id, pageId, { includeTrashed: true });
    return {
      id: page.id,
      title: page.title,
      icon: (page.icon as PageIcon | null) ?? null,
      archived: Boolean(page.archivedAt),
      deleted: Boolean(page.deletedAt),
    };
  }

  /** Schnellsuche über Seitentitel (Trigramm-Index), ohne Suchbegriff die zuletzt bearbeiteten Seiten. */
  async search(user: AuthUser, workspaceId: string, query: string): Promise<SearchResultDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const q = query.trim().slice(0, 200);
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const rows = await this.prisma.client.$queryRaw<
      {
        id: string;
        title: string;
        icon: PageIcon | null;
        path: string | null;
        last_edited_at: Date;
      }[]
    >`
      SELECT p.id::text, p.title, p.icon, p.last_edited_at,
             (SELECT string_agg(NULLIF(a.title, ''), ' / ' ORDER BY nlevel(a.path))
                FROM pages a WHERE a.path @> p.path AND a.id <> p.id AND ${PermissionService.visibleSql(user.id, 'a')}) AS path
        FROM pages p
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.deleted_at IS NULL AND p.kind NOT IN ('ROW_TEMPLATE', 'SYNCED_BLOCK')
         AND ${PermissionService.visibleSql(user.id)}
         ${q ? Prisma.sql`AND p.title ILIKE ${like}` : Prisma.empty}
       ORDER BY ${q ? Prisma.sql`similarity(p.title, ${q}) DESC,` : Prisma.empty} p.last_edited_at DESC
       LIMIT 20`;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      icon: r.icon,
      path: r.path ?? '',
      lastEditedAt: r.last_edited_at.toISOString(),
    }));
  }

  async trashList(user: AuthUser, workspaceId: string): Promise<TrashItemDto[]> {
    const role = await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.$queryRaw<
      {
        id: string;
        title: string;
        icon: PageIcon | null;
        deleted_at: Date;
        deleted_by: string | null;
        parent_title: string | null;
        scope: 'PRIVATE' | 'TEAM';
        owner_id: string;
        created_by_id: string;
      }[]
    >`
      SELECT p.id::text, p.title, p.icon, p.deleted_at, u.name AS deleted_by, par.title AS parent_title,
             p.scope::text AS scope, p.owner_id::text, p.created_by_id::text
        FROM pages p
        LEFT JOIN users u ON u.id = p.deleted_by_id
        LEFT JOIN pages par ON par.id = p.parent_id
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.trash_root_id = p.id
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.deleted_at DESC`;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      icon: r.icon,
      deletedAt: r.deleted_at.toISOString(),
      deletedBy: r.deleted_by,
      parentTitle: r.parent_title,
      canDeletePermanently: this.perms.canDeletePermanently(user.id, role, {
        scope: r.scope,
        ownerId: r.owner_id,
        createdById: r.created_by_id,
      }),
    }));
  }

  async archiveList(user: AuthUser, workspaceId: string): Promise<PageTreeNodeDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.$queryRaw<NodeRow[]>`
      SELECT p.id::text, p.parent_id::text, p.position, p.title, p.icon, p.scope::text AS scope, p.last_edited_at AS edited_at,
             ${hasVisibleChildren((a) => PermissionService.visibleSql(user.id, a))} AS has_children
        FROM pages p
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.archived_at IS NOT NULL AND p.deleted_at IS NULL
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.archived_at DESC`;
    return rows.map(toNode);
  }

  // ---------------------------------------------------------------- Favoriten & Zuletzt

  async favorites(user: AuthUser, workspaceId: string): Promise<FavoriteDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.$queryRaw<(NodeRow & { fav_position: string })[]>`
      SELECT p.id::text, p.parent_id::text, f.position AS fav_position, p.position, p.title, p.icon, p.scope::text AS scope, p.last_edited_at AS edited_at,
             ${hasVisibleChildren((a) => PermissionService.visibleSql(user.id, a))} AS has_children
        FROM favorites f JOIN pages p ON p.id = f.page_id
       WHERE f.user_id = ${user.id}::uuid AND p.workspace_id = ${workspaceId}::uuid
         AND p.deleted_at IS NULL AND ${PermissionService.visibleSql(user.id)}
       ORDER BY f.position, p.id`;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      icon: r.icon,
      position: r.fav_position,
      hasChildren: r.has_children,
      ...(r.edited_at ? { lastEditedAt: r.edited_at.toISOString() } : {}),
    }));
  }

  async addFavorite(user: AuthUser, pageId: string): Promise<void> {
    await this.perms.requirePage(user.id, pageId);
    await this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`fav:${user.id}`}, 0))`;
      const last = await tx.favorite.findFirst({
        where: { userId: user.id },
        orderBy: { position: 'desc' },
      });
      await tx.favorite.upsert({
        where: { userId_pageId: { userId: user.id, pageId } },
        create: { userId: user.id, pageId, position: keyBetween(last?.position ?? null, null) },
        update: {},
      });
    });
  }

  async removeFavorite(user: AuthUser, pageId: string): Promise<void> {
    await this.prisma.client.favorite.deleteMany({ where: { userId: user.id, pageId } });
  }

  async reorderFavorite(
    user: AuthUser,
    pageId: string,
    input: z.output<typeof reorderFavoriteSchema>,
  ): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`fav:${user.id}`}, 0))`;
      const favs = await tx.favorite.findMany({
        where: { userId: user.id, pageId: { not: pageId } },
        orderBy: [{ position: 'asc' }, { pageId: 'asc' }],
      });
      if (
        !(await tx.favorite.findUnique({ where: { userId_pageId: { userId: user.id, pageId } } }))
      )
        throw notFound('Favorit');
      let prev: string | null = favs.at(-1)?.position ?? null;
      let next: string | null = null;
      if (input.afterId) {
        const i = favs.findIndex((f) => f.pageId === input.afterId);
        if (i < 0) throw notFound('Favorit');
        prev = favs[i]!.position;
        next = favs[i + 1]?.position ?? null;
      } else if (input.beforeId) {
        const i = favs.findIndex((f) => f.pageId === input.beforeId);
        if (i < 0) throw notFound('Favorit');
        next = favs[i]!.position;
        prev = favs[i - 1]?.position ?? null;
      }
      await tx.favorite.update({
        where: { userId_pageId: { userId: user.id, pageId } },
        data: { position: keyBetween(prev, next) },
      });
    });
  }

  /**
   * Rückverweise: sichtbare Seiten, die per Erwähnung oder Seitenlink auf diese Seite zeigen.
   * Unterseiten-Blöcke und eingebettete Datenbanken der Elternseite zählen nicht (wie in Notion).
   */
  async backlinks(user: AuthUser, pageId: string): Promise<BacklinkDto[]> {
    await this.perms.requirePage(user.id, pageId);
    const rows = await this.prisma.client.$queryRaw<
      { id: string; title: string; icon: PageIcon | null; path: string | null }[]
    >`
      SELECT p.id::text, p.title, p.icon,
             (SELECT string_agg(NULLIF(a.title, ''), ' / ' ORDER BY nlevel(a.path))
                FROM pages a WHERE a.path @> p.path AND a.id <> p.id AND ${PermissionService.visibleSql(user.id, 'a')}) AS path
        FROM pages p
       WHERE p.id IN (
               SELECT r.page_id FROM block_references r
                 LEFT JOIN blocks b ON b.page_id = r.page_id AND b.id = r.block_id
                WHERE r.target_type = 'page' AND r.target_id = ${pageId}::uuid
                  AND r.page_id <> ${pageId}::uuid
                  AND COALESCE(b.type, '') NOT IN ('subpage', 'database', 'chart'))
         AND p.deleted_at IS NULL AND p.kind NOT IN ('ROW_TEMPLATE', 'SYNCED_BLOCK')
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.last_edited_at DESC
       LIMIT 100`;
    return rows.map((r) => ({ id: r.id, title: r.title, icon: r.icon, path: r.path ?? '' }));
  }

  async recent(user: AuthUser, workspaceId: string): Promise<RecentPageDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.$queryRaw<
      { id: string; title: string; icon: PageIcon | null; visited_at: Date }[]
    >`
      SELECT p.id::text, p.title, p.icon, v.visited_at
        FROM page_visits v JOIN pages p ON p.id = v.page_id
       WHERE v.user_id = ${user.id}::uuid AND p.workspace_id = ${workspaceId}::uuid
         AND p.deleted_at IS NULL AND ${PermissionService.visibleSql(user.id)}
       ORDER BY v.visited_at DESC LIMIT 20`;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      icon: r.icon,
      visitedAt: r.visited_at.toISOString(),
    }));
  }

  // ---------------------------------------------------------------- Hilfen

  private async assertFile(workspaceId: string, fileId: string): Promise<void> {
    const f = await this.prisma.client.file.findUnique({
      where: { id: fileId },
      select: { workspaceId: true },
    });
    if (!f || f.workspaceId !== workspaceId)
      throw new AppError('bad_request', 'Datei gehört nicht zu diesem Workspace');
  }

  private event(
    tx: Tx,
    page: Page,
    type: Parameters<typeof recordEvent>[1]['type'],
    actorId: string,
    payload: Prisma.InputJsonValue,
  ) {
    return recordEvent(tx, {
      workspaceId: page.workspaceId,
      type,
      entityId: page.id,
      actorId,
      audienceUserId: page.scope === 'PRIVATE' ? page.ownerId : null,
      payload,
    });
  }

  private async toDto(user: AuthUser, page: Page): Promise<PageDto> {
    const [breadcrumbs, level, fav, people, childCount, shared, journal] = await Promise.all([
      this.breadcrumbs(user.id, page.id),
      this.perms.level(user.id, page.id),
      this.prisma.client.favorite.findUnique({
        where: { userId_pageId: { userId: user.id, pageId: page.id } },
      }),
      this.prisma.client.user.findMany({
        where: { id: { in: [page.createdById, page.lastEditedById] } },
        select: { id: true, name: true },
      }),
      this.prisma.client.page.count({
        where: {
          parentId: page.id,
          deletedAt: null,
          archivedAt: null,
          kind: { in: ['PAGE', 'DATABASE'] },
        },
      }),
      // 1.3.9: Kann außer mir noch jemand abhaken (mindestens "interagieren")?
      this.prisma.client.$queryRaw<{ shared: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM workspace_members m
           WHERE m.workspace_id = p.workspace_id AND m.user_id <> ${user.id}::uuid
             AND jotion_level_rank(jotion_page_level(p.path, p.scope, p.owner_id, p.workspace_id, m.user_id)) >= 3
        ) AS shared
          FROM pages p WHERE p.id = ${page.id}::uuid`,
      this.journalNav(user, page),
    ]);
    const name = (id: string) => people.find((p) => p.id === id)?.name ?? '';
    return {
      id: page.id,
      workspaceId: page.workspaceId,
      parentId: page.parentId,
      position: page.position,
      title: page.title,
      icon: (page.icon as PageIcon | null) ?? null,
      cover: (page.cover as PageCover | null) ?? null,
      scope: page.scope,
      settings: (page.settings ?? {}) as PageSettings,
      ownerId: page.ownerId,
      hasChildren: childCount > 0,
      createdBy: { id: page.createdById, name: name(page.createdById) },
      lastEditedBy: { id: page.lastEditedById, name: name(page.lastEditedById) },
      createdAt: page.createdAt.toISOString(),
      lastEditedAt: page.lastEditedAt.toISOString(),
      archivedAt: page.archivedAt?.toISOString() ?? null,
      deletedAt: page.deletedAt?.toISOString() ?? null,
      isFavorite: fav !== null,
      breadcrumbs,
      canEdit: !page.deletedAt && atLeast(level, 'edit'),
      level,
      sharedForInteraction: Boolean(shared[0]?.shared),
      kind: page.kind,
      isTemplate: page.isTemplate,
      databaseId: page.databaseId,
      journal,
    };
  }

  /** Eigene Tagesnotiz: ihr Tag und die nächsten Notizen davor und danach. */
  private async journalNav(user: AuthUser, page: Page): Promise<JournalNavDto | null> {
    if (page.kind !== 'PAGE') return null;
    const near = (before: boolean) => Prisma.sql`
      (SELECT jsonb_build_object('date', to_char(x.date, 'YYYY-MM-DD'), 'pageId', x.page_id)
         FROM journal_entries x JOIN pages p ON p.id = x.page_id
        WHERE x.user_id = e.user_id AND x.workspace_id = e.workspace_id
          AND ${before ? Prisma.sql`x.date < e.date` : Prisma.sql`x.date > e.date`}
          AND p.workspace_id = x.workspace_id AND p.deleted_at IS NULL
          AND ${PermissionService.visibleSql(user.id)}
        ORDER BY ${before ? Prisma.sql`x.date DESC` : Prisma.sql`x.date`} LIMIT 1)`;
    const [row] = await this.prisma.client.$queryRaw<JournalNavDto[]>`
      SELECT to_char(e.date, 'YYYY-MM-DD') AS date, ${near(true)} AS prev, ${near(false)} AS next
        FROM journal_entries e
       WHERE e.page_id = ${page.id}::uuid AND e.user_id = ${user.id}::uuid
         AND e.workspace_id = ${page.workspaceId}::uuid`;
    return row ?? null;
  }
}

function toNode(r: NodeRow): PageTreeNodeDto {
  return {
    id: r.id,
    parentId: r.parent_id,
    position: r.position,
    title: r.title,
    icon: r.icon,
    scope: r.scope,
    hasChildren: r.has_children,
    ...(r.edited_at ? { lastEditedAt: r.edited_at.toISOString() } : {}),
  };
}
