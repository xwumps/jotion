import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@jotion/db';
import type { ServerEnv } from '@jotion/shared/env';
import { SERVER_ENV } from '../config/config.module';
import { AppError, notFound } from '../common/errors';
import { recordEvent } from '../events/outbox';
import { PrismaService } from '../infra/prisma.service';
import { CollabService } from '../collab/collab.service';
import { PasswordService } from './password.service';

/** 1.3.6: Workspace für ein neu freigeschaltetes Konto (wie bei der Ersteinrichtung). */
export async function createPersonalWorkspace(
  tx: Prisma.TransactionClient,
  user: { id: string; name: string; locale: string | null },
  defaultLocale: string,
): Promise<string> {
  const locale = user.locale ?? defaultLocale;
  const ws = await tx.workspace.create({
    data: {
      name: locale === 'en' ? `${user.name}'s workspace` : `Workspace von ${user.name}`,
      members: { create: { userId: user.id, role: 'OWNER' } },
    },
  });
  return ws.id;
}

/**
 * 1.3.6: Konto löschen. Team-Inhalte bleiben in ihren Workspaces (Autor wird „Gelöschtes
 * Konto“), private Seiten kommen in den Papierkorb und werden mit ihm endgültig gelöscht.
 * Workspaces, in denen die Person einziger Owner ist, gehen an ein anderes Mitglied; ohne
 * weitere Mitglieder kommen sie in den Workspace-Papierkorb. Anmeldedaten, Sitzungen,
 * Tokens und persönliche Daten werden entfernt.
 */
@Injectable()
export class AccountDeletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly collab: CollabService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async delete(userId: string, actorId: string): Promise<void> {
    const target = await this.prisma.client.user.findUnique({ where: { id: userId } });
    if (!target || target.deletedAt) throw notFound('Konto');
    // Unbenutzbares Passwort (zufällig, nie bekannt)
    const passwordHash = await this.passwords.hash(randomBytes(32).toString('base64url'));
    const locale = target.locale ?? this.env.JOTION_DEFAULT_LOCALE;

    await this.prisma.client.$transaction(async (tx) => {
      if (
        target.isAdmin &&
        (await tx.user.count({
          where: { isAdmin: true, disabledAt: null, deletedAt: null, id: { not: userId } },
        })) === 0
      )
        throw new AppError(
          'validation_failed',
          'Das letzte Admin-Konto lässt sich nicht löschen. Mache zuerst jemand anderen zum Admin.',
        );

      // Workspaces: Owner-Rolle weitergeben oder Workspace in den Papierkorb
      const memberships = await tx.workspaceMember.findMany({ where: { userId } });
      for (const m of memberships) {
        const others = await tx.workspaceMember.findMany({
          where: { workspaceId: m.workspaceId, userId: { not: userId } },
          orderBy: { joinedAt: 'asc' },
        });
        if (others.length === 0) {
          await tx.workspace.updateMany({
            where: { id: m.workspaceId, deletedAt: null },
            data: { deletedAt: new Date() },
          });
          await tx.invitation.updateMany({
            where: { workspaceId: m.workspaceId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        } else if (m.role === 'OWNER' && !others.some((o) => o.role === 'OWNER')) {
          await tx.workspaceMember.update({
            where: {
              workspaceId_userId: { workspaceId: m.workspaceId, userId: others[0]!.userId },
            },
            data: { role: 'OWNER' },
          });
        }
        await tx.workspaceMember.delete({
          where: { workspaceId_userId: { workspaceId: m.workspaceId, userId } },
        });
        await recordEvent(tx, {
          workspaceId: m.workspaceId,
          type: 'members.changed',
          entityId: userId,
          actorId,
        });
      }

      // Private Seiten (samt Unterseiten) in den Papierkorb; der Worker löscht sie endgültig
      await tx.$executeRaw`
        UPDATE pages p
           SET deleted_at = now(), deleted_by_id = ${userId}::uuid, trash_root_id = r.id
          FROM pages r
         WHERE r.scope = 'PRIVATE' AND r.owner_id = ${userId}::uuid AND r.deleted_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM pages pp WHERE pp.id = r.parent_id AND pp.scope = 'PRIVATE'
                             AND pp.owner_id = ${userId}::uuid AND pp.deleted_at IS NULL)
           AND p.path <@ r.path AND p.deleted_at IS NULL`;

      // Persönliche Daten und Zugänge
      await tx.session.deleteMany({ where: { userId } });
      await tx.apiToken.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
      await tx.favorite.deleteMany({ where: { userId } });
      await tx.pageVisit.deleteMany({ where: { userId } });
      await tx.gradeSubject.deleteMany({ where: { userId } });
      await tx.gradeProfile.deleteMany({ where: { userId } });
      // Buchungen, Ziele und Wiederkehrendes zuerst, sie hängen an Konten und Kategorien
      await tx.moneyEntry.deleteMany({ where: { userId } });
      await tx.moneyRecurring.deleteMany({ where: { userId } });
      await tx.moneyGoal.deleteMany({ where: { userId } });
      await tx.moneyDebt.deleteMany({ where: { userId } });
      await tx.moneyCategory.deleteMany({ where: { userId } });
      await tx.moneyAccount.deleteMany({ where: { userId } });
      await tx.moneyProfile.deleteMany({ where: { userId } });
      await tx.focusSession.deleteMany({ where: { userId } });
      await tx.aiProvider.deleteMany({ where: { userId } });
      await tx.aiUsage.deleteMany({ where: { userId } });
      await tx.aiChat.deleteMany({ where: { userId } });
      await tx.pageEdit.deleteMany({ where: { userId } });
      await tx.habit.deleteMany({ where: { userId } });
      await tx.cardState.deleteMany({ where: { userId } });
      await tx.cardReview.deleteMany({ where: { userId } });
      await tx.libraryItem.deleteMany({ where: { userId } });
      await tx.libraryGoal.deleteMany({ where: { userId } });
      // Gemeinsame Rezepte bleiben dem Workspace, "nur für mich" geht mit (samt Einträgen im Wochenplan)
      await tx.recipe.deleteMany({ where: { ownerId: userId } });
      await tx.recipeMark.deleteMany({ where: { userId } });
      // Die Person im Familienplaner bleibt der Familie, nur die Verbindung zum Konto endet
      await tx.familyPerson.updateMany({ where: { userId }, data: { userId: null } });
      await tx.trainingWorkout.deleteMany({ where: { userId } });
      await tx.trainingPlan.deleteMany({ where: { userId } });
      await tx.trainingExercise.deleteMany({ where: { userId } });
      await tx.trainingGoal.deleteMany({ where: { userId } });
      await tx.contact.deleteMany({ where: { userId } });
      await tx.calendarFeed.deleteMany({ where: { userId } });
      await tx.quickCaptureTarget.deleteMany({ where: { userId } });
      await tx.smartHomeConnection.deleteMany({ where: { userId } });
      await tx.dateReminder.deleteMany({ where: { userId } });
      await tx.pushSubscription.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.pagePermission.deleteMany({ where: { userId } });
      await tx.integrationConnection.deleteMany({ where: { ownerId: userId } });

      await tx.user.update({
        where: { id: userId },
        data: {
          name: locale === 'en' ? 'Deleted account' : 'Gelöschtes Konto',
          email: `deleted-${userId}@deleted.invalid`,
          passwordHash,
          isAdmin: false,
          disabledAt: new Date(),
          deletedAt: new Date(),
          approvedAt: target.approvedAt ?? new Date(),
        },
      });
    });
    // Offene Editor-Verbindungen verlieren den Zugriff
    this.collab.revalidate();
  }
}
