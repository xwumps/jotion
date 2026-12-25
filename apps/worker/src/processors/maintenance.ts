import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { PrismaClient } from '@jotion/db';
import { EVENT_RETENTION_DAYS, TRASH_RETENTION_DAYS, WORKSPACE_TRASH_DAYS } from '@jotion/shared';

export interface MaintenanceResult {
  purgedPages: number;
  expiredSessions: number;
  oldEvents: number;
  oldResetTokens: number;
  purgedWorkspaces: number;
  oldCardStates: number;
}

export interface MaintenanceOptions {
  /** Wurzel der Dateiablage; Dateien eines Workspace liegen unter <filesDir>/<workspaceId>/ */
  filesDir?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Aufräumen: alte Papierkorb-Einträge, abgelaufene Sessions, alte Ereignisse und Reset-Tokens,
 * gelöschte Workspaces nach WORKSPACE_TRASH_DAYS samt ihrer Dateien (1.2).
 */
export async function runMaintenance(
  db: PrismaClient,
  now = new Date(),
  opts: MaintenanceOptions = {},
): Promise<MaintenanceResult> {
  const day = 24 * 60 * 60 * 1000;
  const trashCutoff = new Date(now.getTime() - TRASH_RETENTION_DAYS * day);
  // Nur Wurzeln löschen; Unterseiten folgen per ON DELETE CASCADE
  const purgedPages = await db.$executeRaw`
    DELETE FROM pages WHERE trash_root_id = id AND deleted_at < ${trashCutoff}`;
  const expiredSessions = (await db.session.deleteMany({ where: { expiresAt: { lt: now } } }))
    .count;
  const oldEvents = (
    await db.changeEvent.deleteMany({
      where: { publishedAt: { lt: new Date(now.getTime() - EVENT_RETENTION_DAYS * day) } },
    })
  ).count;
  const oldResetTokens = (
    await db.passwordResetToken.deleteMany({
      where: { expiresAt: { lt: new Date(now.getTime() - 7 * day) } },
    })
  ).count;
  // Lernstand gelöschter Karteikarten: erst nach Ablauf der Papierkorb-Frist ohne Wiederholung,
  // damit Rückgängig, Ausschneiden und das Wiederherstellen einer Version ihn behalten
  const oldCardStates = await db.$executeRaw`
    DELETE FROM card_states s
     WHERE s.last_review < ${trashCutoff}
       AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.page_id = s.page_id AND b.id = s.block_id)`;
  const purgedWorkspaces = await purgeWorkspaces(
    db,
    new Date(now.getTime() - WORKSPACE_TRASH_DAYS * day),
    opts.filesDir,
  );
  return {
    purgedPages,
    expiredSessions,
    oldEvents,
    oldResetTokens,
    purgedWorkspaces,
    oldCardStates,
  };
}

/** Endgültig löschen: Datenbank per ON DELETE CASCADE, danach das Dateiverzeichnis. */
async function purgeWorkspaces(
  db: PrismaClient,
  cutoff: Date,
  filesDir: string | undefined,
): Promise<number> {
  const due = await db.workspace.findMany({
    where: { deletedAt: { lt: cutoff } },
    select: { id: true },
    take: 20,
  });
  for (const { id } of due) {
    await db.workspace.delete({ where: { id } });
    if (filesDir && UUID_RE.test(id))
      await rm(join(resolve(filesDir), id), { recursive: true, force: true });
  }
  return due.length;
}
