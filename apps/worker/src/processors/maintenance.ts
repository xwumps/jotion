import { readdir, rm } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type { PrismaClient } from '@jotion/db';
import { EVENT_RETENTION_DAYS, TRASH_RETENTION_DAYS, WORKSPACE_TRASH_DAYS } from '@jotion/shared';

export interface MaintenanceResult {
  purgedPages: number;
  expiredSessions: number;
  oldEvents: number;
  oldResetTokens: number;
  purgedWorkspaces: number;
  oldCardStates: number;
  oldShelfFiles: number;
}

export interface MaintenanceOptions {
  /** Wurzel der Dateiablage; Dateien eines Workspace liegen unter <filesDir>/<workspaceId>/ */
  filesDir?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Aufräumen: alte Papierkorb-Einträge, abgelaufene Sessions, alte Ereignisse und Reset-Tokens,
 * gelöschte Workspaces nach WORKSPACE_TRASH_DAYS samt ihrer Dateien (1.2). Einzelne Dateien löscht
 * der Job nur aus der Ablage gelöschter Konten: Eine Datei, die auf keiner Seite liegt, kann in einer
 * privaten Ablage oder in einer gespeicherten Version stehen und gilt deshalb nicht als verwaist.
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
  const oldShelfFiles = await purgeShelves(db, trashCutoff, opts.filesDir);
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
    oldShelfFiles,
  };
}

/** Private Ablage gelöschter Konten, wie ihre privaten Seiten nach der Frist des Papierkorbs */
async function purgeShelves(
  db: PrismaClient,
  cutoff: Date,
  filesDir: string | undefined,
): Promise<number> {
  const gone = await db.$queryRaw<{ key: string }[]>`
    DELETE FROM files f USING users u
     WHERE u.id = f.shelf_user_id AND u.deleted_at < ${cutoff} AND NOT jotion_file_used(f.id)
    RETURNING f.storage_key AS key`;
  // Was noch auf einer Seite liegt, gehört ab jetzt nur noch zu ihr
  await db.$executeRaw`
    UPDATE files f SET shelf_user_id = NULL, folder_id = NULL FROM users u
     WHERE u.id = f.shelf_user_id AND u.deleted_at < ${cutoff}`;
  if (filesDir)
    for (const { key } of gone) {
      await rm(join(resolve(filesDir), key), { force: true });
      await rm(join(resolve(filesDir), thumbKey(key)), {
        force: true,
      });
    }
  return gone.length;
}

/** Vorschaubild neben der Datei, wie in der API */
const thumbKey = (key: string) => key.replace(/([^/]+)\.[^./]+$/, 'thumbs/$1.webp');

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
    if (!filesDir || !UUID_RE.test(id)) continue;
    const dir = join(resolve(filesDir), id);
    // Mit einer Seite umgezogene Dateien gehören einem anderen Workspace, liegen aber noch hier
    const moved = await db.file.findMany({
      where: { storageKey: { startsWith: `${id}/` } },
      select: { storageKey: true },
    });
    if (!moved.length) {
      await rm(dir, { recursive: true, force: true });
      continue;
    }
    const keep = new Set(moved.flatMap((f) => [f.storageKey, thumbKey(f.storageKey)]));
    const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      const path = join(e.parentPath, e.name);
      if (e.isFile() && !keep.has(relative(resolve(filesDir), path).split(sep).join('/')))
        await rm(path, { force: true });
    }
  }
  return due.length;
}
