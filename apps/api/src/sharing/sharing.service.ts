import { Inject, Injectable } from '@nestjs/common';
import type { Page, Prisma, ShareLink } from '@jotion/db';
import {
  createShareLinkSchema,
  joinShareLinkSchema,
  setPermissionSchema,
  updateGuestSchema,
  updateShareLinkSchema,
  type GuestRootDto,
  type JoinShareLinkResultDto,
  type PageIcon,
  type PermissionEntryDto,
  type PermissionLevel,
  type ShareLinkDto,
  type ShareLinkInfoDto,
  type ShareLinkLevel,
  type SharingDto,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { SessionService } from '../auth/session.service';
import { CollabService } from '../collab/collab.service';
import { AppError, forbidden, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { AuthUser } from '../common/request-context';
import { generateToken } from '../common/tokens';
import { parse } from '../common/validation';
import { SERVER_ENV } from '../config/config.module';
import { recordEvent } from '../events/outbox';
import { PrismaService } from '../infra/prisma.service';
import { atLeast, PermissionService } from '../permissions/permission.service';

/** Seitenarten, auf denen Freigaben gesetzt werden können (Zeilen erben von der Datenbank) */
const SHAREABLE = new Set(['PAGE', 'DATABASE']);

/** Gäste, die bisher nur "Gast" heißen (Lese-Links verlangen keinen Namen) */
const DEFAULT_GUEST_NAME = 'Gast';

type LinkWithGuests = ShareLink & {
  guests: { userId: string; createdAt: Date; lastSeenAt: Date; user: { name: string } }[];
};

/**
 * Phase 10: Teilen. Angaben je Mitglied oder für alle Mitglieder (Team-Seiten), vererbt an
 * Unterseiten.
 * 1.3.8: Freigabelinks (ansehen, kommentieren, bearbeiten; optional mit Ablauf). Wer einen Link
 * öffnet, wird Gast: ein Nutzer ohne Passwort mit der Rolle GUEST im Workspace, der über
 * jotion_page_level nur die per Link geteilten Seiten samt Unterseiten erreicht.
 */
@Injectable()
export class SharingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly collab: CollabService,
    private readonly sessions: SessionService,
    private readonly rateLimit: RateLimitService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async get(user: AuthUser, pageId: string): Promise<SharingDto> {
    const { page, level, role } = await this.perms.requirePage(user.id, pageId, {
      includeTrashed: true,
    });
    // Gäste verwalten keine Freigaben, auch nicht mit vollen Rechten über einen Link
    const canManage = atLeast(level, 'full') && SHAREABLE.has(page.kind) && role !== 'GUEST';
    const ancestors = await this.prisma.client.$queryRaw<
      { id: string; title: string; depth: number }[]
    >`SELECT id::text, title, nlevel(path) AS depth FROM pages
       WHERE workspace_id = ${page.workspaceId}::uuid
         AND path @> (SELECT path FROM pages WHERE id = ${page.id}::uuid)`;
    const depth = new Map(ancestors.map((a) => [a.id, a.depth]));
    const titles = new Map(ancestors.map((a) => [a.id, a.title]));
    const perms = await this.prisma.client.pagePermission.findMany({
      where: { pageId: { in: ancestors.map((a) => a.id) } },
    });
    // Nächstgelegene Angabe je Nutzer (bzw. für alle) gewinnt
    perms.sort((a, b) => (depth.get(b.pageId) ?? 0) - (depth.get(a.pageId) ?? 0));
    const seen = new Set<string>();
    const nearest = perms.filter((p) => {
      const k = p.userId ?? '*';
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const members = await this.prisma.client.workspaceMember.findMany({
      where: { workspaceId: page.workspaceId, role: { not: 'GUEST' } },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { joinedAt: 'asc' },
    });
    const users = new Map(members.map((m) => [m.userId, m.user]));
    const levels = await this.memberLevels(
      page,
      members.map((m) => m.userId),
    );
    const general = nearest.find((p) => p.userId === null);
    const entries: PermissionEntryDto[] = nearest
      .filter((p) => p.userId === null || users.has(p.userId))
      .map((p) => ({
        userId: p.userId,
        name: p.userId ? (users.get(p.userId)?.name ?? null) : null,
        email: p.userId ? (users.get(p.userId)?.email ?? null) : null,
        level: p.level,
        sourcePageId: p.pageId,
        sourceTitle: titles.get(p.pageId) ?? '',
        inherited: p.pageId !== page.id,
      }));
    const links = canManage
      ? await this.prisma.client.shareLink.findMany({
          where: { pageId: page.id },
          include: this.linkInclude,
          orderBy: { createdAt: 'asc' },
        })
      : [];
    return {
      pageId: page.id,
      scope: page.scope,
      myLevel: level,
      canManage,
      general: page.scope === 'TEAM' ? (general?.level ?? 'full') : 'none',
      entries,
      // Wer keine Rechte verwaltet, sieht nur die Angaben, nicht die Stufen aller Mitglieder
      members: canManage
        ? members.map((m) => ({
            userId: m.userId,
            name: m.user.name,
            email: m.user.email,
            level: levels.get(m.userId) ?? 'none',
            fixed: page.scope === 'TEAM' ? m.role === 'OWNER' : m.userId === page.ownerId,
          }))
        : [],
      links: links.map((l) => this.toLinkDto(l)),
    };
  }

  /** Angabe setzen oder entfernen (verlangt volle Rechte). */
  async setPermission(user: AuthUser, pageId: string, body: unknown): Promise<SharingDto> {
    const input = parse(setPermissionSchema, body);
    const page = await this.requireManage(user, pageId);
    if (input.userId === null && page.scope === 'PRIVATE')
      throw new AppError(
        'validation_failed',
        'Private Seiten haben keine Angabe für alle Mitglieder',
      );
    if (input.userId) {
      const m = await this.perms.memberRole(input.userId, page.workspaceId);
      if (!m) throw notFound('Mitglied');
      if (page.scope === 'PRIVATE' && input.userId === page.ownerId)
        throw new AppError(
          'validation_failed',
          'Der Owner einer privaten Seite hat immer volle Rechte',
        );
      if (page.scope === 'TEAM' && m === 'OWNER')
        throw new AppError(
          'validation_failed',
          'Workspace-Owner haben auf Team-Seiten immer volle Rechte',
        );
    }
    await this.prisma.client.$transaction(async (tx) => {
      const existing = await tx.pagePermission.findFirst({
        where: { pageId: page.id, userId: input.userId },
      });
      if (input.level === null) {
        if (existing) await tx.pagePermission.delete({ where: { id: existing.id } });
      } else if (existing) {
        await tx.pagePermission.update({
          where: { id: existing.id },
          data: { level: input.level },
        });
      } else {
        await tx.pagePermission.create({
          data: {
            workspaceId: page.workspaceId,
            pageId: page.id,
            userId: input.userId,
            level: input.level,
            createdById: user.id,
          },
        });
      }
      // Wer Rechte verwaltet, sperrt sich nicht selbst aus
      const [own] = await tx.$queryRaw<{ level: PermissionLevel }[]>`
        SELECT jotion_page_level(path, scope, owner_id, workspace_id, ${user.id}::uuid) AS level
          FROM pages WHERE id = ${page.id}::uuid`;
      if (!own || !atLeast(own.level, 'full')) {
        const mine = await tx.pagePermission.findFirst({
          where: { pageId: page.id, userId: user.id },
        });
        if (mine)
          await tx.pagePermission.update({ where: { id: mine.id }, data: { level: 'full' } });
        else
          await tx.pagePermission.create({
            data: {
              workspaceId: page.workspaceId,
              pageId: page.id,
              userId: user.id,
              level: 'full',
              createdById: user.id,
            },
          });
      }
      await recordEvent(tx, {
        workspaceId: page.workspaceId,
        type: 'page.access.changed',
        entityId: page.id,
        actorId: user.id,
        audienceUserId: null,
        payload: {},
      });
    });
    // Offene Editoren mit neuen Rechten verbinden (schreibgeschützt oder nicht)
    this.collab.revalidate();
    return this.get(user, page.id);
  }

  // ------------------------------------------------------------ Freigabelinks verwalten

  private readonly linkInclude = {
    guests: {
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: 'asc' as const },
    },
  } satisfies Prisma.ShareLinkInclude;

  async createLink(user: AuthUser, pageId: string, body: unknown): Promise<ShareLinkDto> {
    const input = parse(createShareLinkSchema, body ?? {});
    const page = await this.requireManage(user, pageId);
    const count = await this.prisma.client.shareLink.count({ where: { pageId: page.id } });
    if (count >= 20) throw new AppError('conflict', 'Höchstens 20 Links pro Seite');
    const link = await this.prisma.client.shareLink.create({
      data: {
        workspaceId: page.workspaceId,
        pageId: page.id,
        token: generateToken(),
        level: input.level,
        label: input.label || null,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        createdById: user.id,
      },
      include: this.linkInclude,
    });
    return this.toLinkDto(link);
  }

  async updateLink(user: AuthUser, linkId: string, body: unknown): Promise<ShareLinkDto> {
    const input = parse(updateShareLinkSchema, body);
    const link = await this.requireLink(user, linkId);
    const updated = await this.prisma.client.shareLink.update({
      where: { id: link.id },
      data: {
        ...(input.level ? { level: input.level } : {}),
        ...(input.label !== undefined ? { label: input.label || null } : {}),
        ...(input.expiresAt !== undefined
          ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
          : {}),
      },
      include: this.linkInclude,
    });
    // Offene Editoren der Gäste mit der neuen Stufe verbinden
    this.collab.revalidate();
    return this.toLinkDto(updated);
  }

  async deleteLink(user: AuthUser, linkId: string): Promise<void> {
    const link = await this.requireLink(user, linkId);
    const guests = await this.prisma.client.shareLinkGuest.findMany({
      where: { linkId: link.id },
      select: { userId: true },
    });
    await this.prisma.client.shareLink.delete({ where: { id: link.id } });
    await this.cleanupGuests(
      guests.map((g) => g.userId),
      link.workspaceId,
    );
    this.collab.revalidate();
  }

  /** Einen Gast von einem Link entfernen (er verliert den Zugriff darüber sofort). */
  async removeGuest(user: AuthUser, linkId: string, guestId: string): Promise<void> {
    const link = await this.requireLink(user, linkId);
    const { count } = await this.prisma.client.shareLinkGuest.deleteMany({
      where: { linkId: link.id, userId: guestId },
    });
    if (!count) throw notFound('Gast');
    await this.cleanupGuests([guestId], link.workspaceId);
    this.collab.revalidate();
  }

  /**
   * Gäste ohne weitere Links im Workspace verlieren die Mitgliedschaft; ohne Links überhaupt
   * wird der Gast-Nutzer gelöscht (samt Sitzungen).
   */
  private async cleanupGuests(userIds: string[], workspaceId: string): Promise<void> {
    for (const userId of new Set(userIds)) {
      const inWorkspace = await this.prisma.client.shareLinkGuest.count({
        where: { userId, link: { workspaceId } },
      });
      if (!inWorkspace)
        await this.prisma.client.workspaceMember.deleteMany({
          where: { workspaceId, userId, role: 'GUEST' },
        });
      const anywhere = await this.prisma.client.shareLinkGuest.count({ where: { userId } });
      if (anywhere) continue;
      // Ohne Links: abmelden; löschen nur, wenn der Gast nichts angelegt hat (sonst bleibt er
      // als Autor von Seiten und Kommentaren stehen, ganz ohne Zugriff)
      await this.sessions.revokeAllForUser(userId);
      await this.prisma.client.user
        .deleteMany({ where: { id: userId, isGuest: true } })
        .catch(() => undefined);
    }
  }

  private async requireLink(user: AuthUser, linkId: string): Promise<ShareLink> {
    const link = await this.prisma.client.shareLink.findUnique({ where: { id: linkId } });
    if (!link) throw notFound('Link');
    await this.requireManage(user, link.pageId);
    return link;
  }

  private toLinkDto(l: LinkWithGuests): ShareLinkDto {
    return {
      id: l.id,
      pageId: l.pageId,
      url: this.url(l.token),
      level: l.level as ShareLinkLevel,
      label: l.label,
      expiresAt: l.expiresAt?.toISOString() ?? null,
      expired: !!l.expiresAt && l.expiresAt <= new Date(),
      createdAt: l.createdAt.toISOString(),
      guests: l.guests.map((g) => ({
        userId: g.userId,
        name: g.user.name,
        joinedAt: g.createdAt.toISOString(),
        lastSeenAt: g.lastSeenAt.toISOString(),
      })),
    };
  }

  // ------------------------------------------------------------ Links öffnen (Gäste)

  /** Link samt Seite, solange Seite und Workspace bestehen (sonst 404). */
  private async openLink(token: string) {
    const link = await this.prisma.client.shareLink.findUnique({
      where: { token },
      include: {
        page: true,
        workspace: { select: { name: true, deletedAt: true } },
      },
    });
    if (
      !link ||
      link.workspace.deletedAt ||
      link.page.deletedAt ||
      link.page.kind === 'ROW_TEMPLATE'
    )
      throw notFound('Seite');
    return link;
  }

  /** Vorschau vor dem Öffnen: Titel, Stufe, ob ein Name nötig ist (keine Inhalte). */
  async info(viewer: AuthUser | undefined, token: string): Promise<ShareLinkInfoDto> {
    const link = await this.openLink(token);
    const expired = !!link.expiresAt && link.expiresAt <= new Date();
    let memberAccess = false;
    let signedInWithoutAccess = false;
    let joined = false;
    if (viewer && !viewer.isGuest) {
      const role = await this.perms.memberRole(viewer.id, link.workspaceId);
      memberAccess = !!role && atLeast(await this.perms.level(viewer.id, link.pageId), 'view');
      signedInWithoutAccess = !memberAccess;
    } else if (viewer?.isGuest) {
      joined = !!(await this.prisma.client.shareLinkGuest.findUnique({
        where: { linkId_userId: { linkId: link.id, userId: viewer.id } },
      }));
    }
    return {
      status: expired ? 'expired' : 'ok',
      level: link.level as ShareLinkLevel,
      page: {
        id: link.page.id,
        workspaceId: link.workspaceId,
        title: link.page.title,
        // Hochgeladene Icons sind erst nach dem Beitritt abrufbar
        icon:
          ((link.page.icon as PageIcon | null)?.type === 'file'
            ? null
            : (link.page.icon as PageIcon | null)) ?? null,
      },
      workspaceName: link.workspace.name,
      requiresName: link.level !== 'view',
      memberAccess,
      signedInWithoutAccess,
      joined,
      guestName: viewer?.isGuest ? viewer.name : null,
    };
  }

  /**
   * Link öffnen: legt (falls nötig) einen Gast an, verbindet ihn mit dem Link und liefert ein
   * neues Gast-Token, wenn der Browser noch keins hat.
   */
  async join(
    viewer: AuthUser | undefined,
    token: string,
    body: unknown,
    meta: { userAgent?: string; ip?: string },
  ): Promise<{ result: JoinShareLinkResultDto; sessionToken: string | null }> {
    const input = parse(joinShareLinkSchema, body ?? {});
    const link = await this.openLink(token);
    if (link.expiresAt && link.expiresAt <= new Date())
      throw new AppError('forbidden', 'Dieser Link ist abgelaufen');
    if (viewer && !viewer.isGuest)
      throw new AppError(
        'conflict',
        'Du bist mit einem Konto angemeldet. Melde dich ab, um den Link als Gast zu öffnen.',
      );
    if (link.level !== 'view' && !input.name && (!viewer || viewer.name === DEFAULT_GUEST_NAME))
      throw new AppError('validation_failed', 'Bitte gib deinen Namen an');
    if (!viewer) await this.rateLimit.hit(`share:join:${meta.ip ?? 'unknown'}`, 30, 15 * 60);

    const name = input.name ?? viewer?.name ?? DEFAULT_GUEST_NAME;
    const userId = await this.prisma.client.$transaction(async (tx) => {
      let id = viewer?.id;
      if (!id) {
        const guest = await tx.user.create({
          data: {
            email: `guest-${crypto.randomUUID()}@guest.invalid`,
            name,
            passwordHash: '',
            isGuest: true,
            approvedAt: new Date(),
          },
        });
        id = guest.id;
      } else if (input.name && input.name !== viewer!.name) {
        await tx.user.update({ where: { id }, data: { name: input.name } });
      }
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: link.workspaceId, userId: id } },
        create: { workspaceId: link.workspaceId, userId: id, role: 'GUEST' },
        update: {},
      });
      await tx.shareLinkGuest.upsert({
        where: { linkId_userId: { linkId: link.id, userId: id } },
        create: { linkId: link.id, userId: id },
        update: { lastSeenAt: new Date() },
      });
      return id;
    });
    const sessionToken = viewer ? null : await this.sessions.create(userId, meta);
    return { result: { workspaceId: link.workspaceId, pageId: link.pageId }, sessionToken };
  }

  /** Einstiegsseiten eines Gasts in einem Workspace (gültige Links, höchste Stufe je Seite). */
  async guestRoots(user: AuthUser, workspaceId: string): Promise<GuestRootDto[]> {
    if (!user.isGuest) throw notFound('Workspace');
    const rows = await this.prisma.client.$queryRaw<
      {
        id: string;
        title: string;
        icon: PageIcon | null;
        kind: 'PAGE' | 'DATABASE';
        level: ShareLinkLevel;
      }[]
    >`SELECT DISTINCT ON (p.id) p.id::text, p.title, p.icon, p.kind::text AS kind, l.level::text AS level
        FROM share_link_guests g
        JOIN share_links l ON l.id = g.link_id
        JOIN pages p ON p.id = l.page_id
       WHERE g.user_id = ${user.id}::uuid AND l.workspace_id = ${workspaceId}::uuid
         AND p.deleted_at IS NULL AND (l.expires_at IS NULL OR l.expires_at > now())
       ORDER BY p.id, jotion_level_rank(l.level::text) DESC`;
    // Zuletzt gesehen auffrischen (für die Gästeliste im Teilen-Dialog)
    await this.prisma.client.shareLinkGuest.updateMany({
      where: { userId: user.id, link: { workspaceId } },
      data: { lastSeenAt: new Date() },
    });
    return rows
      .sort((a, b) => a.title.localeCompare(b.title))
      .map((r) => ({ pageId: r.id, title: r.title, icon: r.icon, kind: r.kind, level: r.level }));
  }

  /** Gast ändert seinen Namen (für andere sichtbar). */
  async renameGuest(user: AuthUser, body: unknown): Promise<{ name: string }> {
    if (!user.isGuest) throw notFound('Gast');
    const { name } = parse(updateGuestSchema, body);
    await this.prisma.client.user.update({ where: { id: user.id }, data: { name } });
    return { name };
  }

  /** Gast beendet den Zugang in diesem Browser. */
  async leave(user: AuthUser): Promise<void> {
    if (!user.isGuest) throw notFound('Gast');
    await this.sessions.revoke(user.sessionId);
  }

  private async requireManage(user: AuthUser, pageId: string): Promise<Page> {
    const { page } = await this.perms.requirePage(user.id, pageId, { level: 'full' }).catch((e) => {
      if (e instanceof AppError && e.code === 'forbidden')
        throw forbidden('Nur mit vollen Rechten lassen sich Freigaben ändern');
      throw e;
    });
    if (!SHAREABLE.has(page.kind))
      throw new AppError(
        'validation_failed',
        'Zeilen erben die Freigaben ihrer Datenbank; bitte dort ändern',
      );
    return page;
  }

  private async memberLevels(page: Page, userIds: string[]): Promise<Map<string, PermissionLevel>> {
    if (!userIds.length) return new Map();
    const rows = await this.prisma.client.$queryRaw<{ user_id: string; level: PermissionLevel }[]>`
      SELECT u::text AS user_id, jotion_page_level(p.path, p.scope, p.owner_id, p.workspace_id, u) AS level
        FROM pages p, unnest(${userIds}::uuid[]) AS u WHERE p.id = ${page.id}::uuid`;
    return new Map(rows.map((r) => [r.user_id, r.level]));
  }

  private url(token: string): string {
    return new URL(`/share/${token}`, this.env.JOTION_PUBLIC_URL).toString();
  }
}
