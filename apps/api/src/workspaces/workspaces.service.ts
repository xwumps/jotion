import type { WorkspaceRole as WorkspaceRoleDb } from '@jotion/db';
import { Inject, Injectable } from '@nestjs/common';
import { WORKSPACE_TRASH_DAYS } from '@jotion/shared';
import type {
  DeletedWorkspaceDto,
  InvitationDto,
  MemberDto,
  PageIcon,
  ResetLinkDto,
  WorkspaceSummaryDto,
  createInvitationSchema,
  createWorkspaceSchema,
  deleteWorkspaceSchema,
  updateMemberSchema,
  updateWorkspaceSchema,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import type { z } from 'zod';
import { SERVER_ENV } from '../config/config.module';
import { AppError, forbidden, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { generateToken, hashToken } from '../common/tokens';
import { recordEvent } from '../events/outbox';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { SessionService } from '../auth/session.service';
import { CollabService } from '../collab/collab.service';

const RESET_LINK_HOURS = 24;
const DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly sessions: SessionService,
    private readonly collab: CollabService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async create(
    user: AuthUser,
    input: z.output<typeof createWorkspaceSchema>,
  ): Promise<WorkspaceSummaryDto> {
    const ws = await this.prisma.client.workspace.create({
      data: {
        name: input.name,
        icon: input.icon ?? undefined,
        members: { create: { userId: user.id, role: 'OWNER' } },
      },
    });
    return { id: ws.id, name: ws.name, icon: (ws.icon as PageIcon | null) ?? null, role: 'OWNER' };
  }

  async get(user: AuthUser, workspaceId: string): Promise<WorkspaceSummaryDto> {
    const role = await this.perms.requireMember(user.id, workspaceId);
    const ws = await this.prisma.client.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    return { id: ws.id, name: ws.name, icon: (ws.icon as PageIcon | null) ?? null, role };
  }

  async update(
    user: AuthUser,
    workspaceId: string,
    input: z.output<typeof updateWorkspaceSchema>,
  ): Promise<WorkspaceSummaryDto> {
    await this.perms.requireOwner(user.id, workspaceId);
    const ws = await this.prisma.client.$transaction(async (tx) => {
      const ws = await tx.workspace.update({
        where: { id: workspaceId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.icon !== undefined ? { icon: input.icon ?? undefined } : {}),
        },
      });
      await recordEvent(tx, {
        workspaceId,
        type: 'workspace.updated',
        entityId: workspaceId,
        actorId: user.id,
      });
      return ws;
    });
    return { id: ws.id, name: ws.name, icon: (ws.icon as PageIcon | null) ?? null, role: 'OWNER' };
  }

  /**
   * 1.2: Workspace in den Papierkorb legen (nur Owner, Bestätigung mit dem Namen). Für alle
   * Mitglieder sofort unsichtbar, Integrationen und Automatisierungen ruhen; nach
   * WORKSPACE_TRASH_DAYS löscht der Worker ihn endgültig.
   */
  async remove(
    user: AuthUser,
    workspaceId: string,
    input: z.output<typeof deleteWorkspaceSchema>,
  ): Promise<void> {
    await this.perms.requireOwner(user.id, workspaceId);
    const ws = await this.prisma.client.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    if (input.confirmName.trim() !== ws.name.trim())
      throw new AppError('validation_failed', 'Der eingegebene Name stimmt nicht');
    await this.prisma.client.$transaction(async (tx) => {
      await tx.workspace.update({ where: { id: workspaceId }, data: { deletedAt: new Date() } });
      await tx.invitation.updateMany({
        where: { workspaceId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await recordEvent(tx, {
        workspaceId,
        type: 'workspace.updated',
        entityId: workspaceId,
        actorId: user.id,
      });
    });
    // Offene Editor-Verbindungen neu prüfen: sie verlieren den Zugriff
    this.collab.revalidate();
  }

  /** 1.2: gelöschte Workspaces, in denen die Person Owner ist. */
  async deleted(user: AuthUser): Promise<DeletedWorkspaceDto[]> {
    const rows = await this.prisma.client.workspace.findMany({
      where: {
        deletedAt: { not: null },
        members: { some: { userId: user.id, role: 'OWNER' } },
      },
      orderBy: { deletedAt: 'desc' },
    });
    return rows.map((w) => ({
      id: w.id,
      name: w.name,
      icon: (w.icon as PageIcon | null) ?? null,
      deletedAt: w.deletedAt!.toISOString(),
      purgeAt: new Date(w.deletedAt!.getTime() + WORKSPACE_TRASH_DAYS * DAY).toISOString(),
    }));
  }

  /** 1.2: Workspace aus dem Papierkorb holen (Owner). */
  async restore(user: AuthUser, workspaceId: string): Promise<WorkspaceSummaryDto> {
    const member = await this.prisma.client.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: user.id } },
      include: { workspace: true },
    });
    if (!member || !member.workspace.deletedAt) throw notFound('Workspace');
    if (member.role !== 'OWNER') throw forbidden('Nur Workspace-Owner dürfen das');
    const ws = await this.prisma.client.workspace.update({
      where: { id: workspaceId },
      data: { deletedAt: null },
    });
    return { id: ws.id, name: ws.name, icon: (ws.icon as PageIcon | null) ?? null, role: 'OWNER' };
  }

  async members(user: AuthUser, workspaceId: string, withGuests = false): Promise<MemberDto[]> {
    // 1.3.8: Gäste sehen Namen (für Personen-Spalten), aber keine E-Mail-Adressen
    const role = await this.perms.requireMember(user.id, workspaceId, { guests: true });
    const rows = await this.prisma.client.workspaceMember.findMany({
      where: { workspaceId, role: { not: 'GUEST' } },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { joinedAt: 'asc' },
    });
    const list: MemberDto[] = rows.map((m) => ({
      userId: m.userId,
      name: m.user.name,
      email: role === 'GUEST' ? '' : m.user.email,
      role: m.role as 'OWNER' | 'MEMBER',
      joinedAt: m.joinedAt.toISOString(),
    }));
    if (!withGuests) return list;
    // 1.3.9: Gäste für Personen-Spalten, nur mit Namen. Mitglieder sehen alle Gäste des
    // Workspace, Gäste nur die, die über einen Link auf dieselbe Seite gekommen sind.
    const guests = await this.prisma.client.$queryRaw<
      { user_id: string; name: string; joined_at: Date }[]
    >`SELECT m.user_id::text, u.name, m.joined_at
        FROM workspace_members m JOIN users u ON u.id = m.user_id
       WHERE m.workspace_id = ${workspaceId}::uuid AND m.role::text = 'GUEST'
         AND (${role !== 'GUEST'} OR m.user_id = ${user.id}::uuid OR EXISTS (
           SELECT 1 FROM share_link_guests g1
             JOIN share_links l1 ON l1.id = g1.link_id
             JOIN share_links l2 ON l2.page_id = l1.page_id
             JOIN share_link_guests g2 ON g2.link_id = l2.id
            WHERE g1.user_id = ${user.id}::uuid AND g2.user_id = m.user_id))
       ORDER BY m.joined_at`;
    return [
      ...list,
      ...guests.map((g) => ({
        userId: g.user_id,
        name: g.name,
        email: '',
        role: 'MEMBER' as const,
        joinedAt: g.joined_at.toISOString(),
        guest: true,
      })),
    ];
  }

  async updateMember(
    user: AuthUser,
    workspaceId: string,
    userId: string,
    input: z.output<typeof updateMemberSchema>,
  ): Promise<void> {
    await this.perms.requireOwner(user.id, workspaceId);
    await this.prisma.client.$transaction(async (tx) => {
      const member = await tx.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      });
      // Gäste werden über ihre Freigabelinks verwaltet, nicht hier
      if (!member || member.role === 'GUEST') throw notFound('Mitglied');
      if (member.role === 'OWNER' && input.role !== 'OWNER')
        await assertNotLastOwner(tx, workspaceId);
      await tx.workspaceMember.update({
        where: { workspaceId_userId: { workspaceId, userId } },
        data: { role: input.role },
      });
      await recordEvent(tx, {
        workspaceId,
        type: 'members.changed',
        entityId: userId,
        actorId: user.id,
      });
    });
  }

  /** Owner entfernt Mitglied, oder Mitglied verlässt den Workspace selbst. */
  async removeMember(user: AuthUser, workspaceId: string, userId: string): Promise<void> {
    if (userId !== user.id) await this.perms.requireOwner(user.id, workspaceId);
    else await this.perms.requireMember(user.id, workspaceId);
    await this.prisma.client.$transaction(async (tx) => {
      const member = await tx.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      });
      if (!member) throw notFound('Mitglied');
      if (member.role === 'OWNER') await assertNotLastOwner(tx, workspaceId);
      await tx.workspaceMember.delete({ where: { workspaceId_userId: { workspaceId, userId } } });
      await recordEvent(tx, {
        workspaceId,
        type: 'members.changed',
        entityId: userId,
        actorId: user.id,
      });
    });
  }

  async invitations(user: AuthUser, workspaceId: string): Promise<InvitationDto[]> {
    await this.perms.requireOwner(user.id, workspaceId);
    const rows = await this.prisma.client.invitation.findMany({
      where: { workspaceId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.filter((i) => i.uses < i.maxUses).map(toInvitationDto);
  }

  async createInvitation(
    user: AuthUser,
    workspaceId: string,
    input: z.output<typeof createInvitationSchema>,
  ): Promise<InvitationDto> {
    await this.perms.requireOwner(user.id, workspaceId);
    const token = generateToken();
    const inv = await this.prisma.client.invitation.create({
      data: {
        workspaceId,
        tokenHash: hashToken(token),
        role: input.role,
        note: input.note ?? null,
        maxUses: input.maxUses,
        createdById: user.id,
        expiresAt: new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000),
      },
    });
    return { ...toInvitationDto(inv), url: this.url(`/invite/${token}`) };
  }

  async revokeInvitation(user: AuthUser, workspaceId: string, invitationId: string): Promise<void> {
    await this.perms.requireOwner(user.id, workspaceId);
    const res = await this.prisma.client.invitation.updateMany({
      where: { id: invitationId, workspaceId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (res.count === 0) throw notFound('Einladung');
  }

  /**
   * Passwort-Reset ohne E-Mail: Owner erzeugt einen Link für ein Mitglied.
   * Nur erlaubt, wenn der Owner in JEDEM Workspace des Mitglieds Owner ist,
   * damit niemand über einen eigenen Workspace fremde Konten übernehmen kann.
   */
  async createResetLink(
    user: AuthUser,
    workspaceId: string,
    targetUserId: string,
  ): Promise<ResetLinkDto> {
    await this.perms.requireOwner(user.id, workspaceId);
    if (targetUserId === user.id)
      throw new AppError('bad_request', 'Eigenes Passwort bitte in den Kontoeinstellungen ändern');
    const targetWorkspaces = await this.prisma.client.workspaceMember.findMany({
      where: { userId: targetUserId, role: { not: 'GUEST' } },
      select: { workspaceId: true },
    });
    if (!targetWorkspaces.some((w) => w.workspaceId === workspaceId)) throw notFound('Mitglied');
    const ownerOf = await this.prisma.client.workspaceMember.findMany({
      where: {
        userId: user.id,
        role: 'OWNER',
        workspaceId: { in: targetWorkspaces.map((w) => w.workspaceId) },
      },
      select: { workspaceId: true },
    });
    if (ownerOf.length !== targetWorkspaces.length) {
      throw forbidden('Das Mitglied gehört auch zu Workspaces, in denen du kein Owner bist');
    }
    const token = generateToken();
    const expiresAt = new Date(Date.now() + RESET_LINK_HOURS * 60 * 60 * 1000);
    await this.prisma.client.$transaction([
      // Ältere offene Links ungültig machen
      this.prisma.client.passwordResetToken.updateMany({
        where: { userId: targetUserId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.client.passwordResetToken.create({
        data: {
          userId: targetUserId,
          tokenHash: hashToken(token),
          createdById: user.id,
          expiresAt,
        },
      }),
    ]);
    return { url: this.url(`/reset-password/${token}`), expiresAt: expiresAt.toISOString() };
  }

  private url(path: string): string {
    return new URL(path, this.env.JOTION_PUBLIC_URL).toString();
  }

  /** Für Tests und späteres Deaktivieren: alle Sessions eines Nutzers beenden. */
  revokeSessions(userId: string): Promise<void> {
    return this.sessions.revokeAllForUser(userId);
  }
}

async function assertNotLastOwner(
  tx: {
    workspaceMember: {
      count: (a: { where: { workspaceId: string; role: 'OWNER' } }) => Promise<number>;
    };
  },
  workspaceId: string,
) {
  const owners = await tx.workspaceMember.count({ where: { workspaceId, role: 'OWNER' } });
  if (owners <= 1) throw new AppError('conflict', 'Ein Workspace braucht mindestens einen Owner');
}

function toInvitationDto(i: {
  id: string;
  role: WorkspaceRoleDb;
  note: string | null;
  expiresAt: Date;
  maxUses: number;
  uses: number;
  createdAt: Date;
}): InvitationDto {
  return {
    id: i.id,
    // Einladungen vergeben nie die Gast-Rolle
    role: i.role as 'OWNER' | 'MEMBER',
    note: i.note,
    expiresAt: i.expiresAt.toISOString(),
    maxUses: i.maxUses,
    uses: i.uses,
    createdAt: i.createdAt.toISOString(),
  };
}
