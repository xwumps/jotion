import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPrismaClient } from '@jotion/db';
import { afterAll, describe, expect, it } from 'vitest';
import { runMaintenance } from './maintenance';

// Läuft gegen DATABASE_URL (Testdatenbank). Legt eigene Daten an und räumt sie auf.
const db = createPrismaClient();
afterAll(() => db.$disconnect());

describe('Wartung', () => {
  it('löscht nur Papierkorb-Wurzeln älter als 30 Tage samt Teilbaum', async () => {
    const s = Date.now();
    const user = await db.user.create({
      data: { email: `m-${s}@test.local`, name: 'M', passwordHash: 'x' },
    });
    const ws = await db.workspace.create({ data: { name: 'Wartung' } });
    const base = {
      workspaceId: ws.id,
      position: 'a0',
      scope: 'TEAM' as const,
      ownerId: user.id,
      createdById: user.id,
      lastEditedById: user.id,
    };
    const old = await db.page.create({ data: { ...base, title: 'alt' } });
    const oldChild = await db.page.create({
      data: { ...base, title: 'alt-kind', parentId: old.id },
    });
    const fresh = await db.page.create({ data: { ...base, title: 'neu' } });
    const alive = await db.page.create({ data: { ...base, title: 'lebt' } });
    const longAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await db.page.updateMany({
      where: { id: { in: [old.id, oldChild.id] } },
      data: { deletedAt: longAgo, trashRootId: old.id },
    });
    await db.page.update({
      where: { id: fresh.id },
      data: { deletedAt: new Date(), trashRootId: fresh.id },
    });
    await db.session.create({
      data: { userId: user.id, tokenHash: `t-${s}`, expiresAt: new Date(Date.now() - 1000) },
    });

    const result = await runMaintenance(db);
    expect(result.purgedPages).toBeGreaterThanOrEqual(1);
    expect(result.expiredSessions).toBeGreaterThanOrEqual(1);
    expect(await db.page.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await db.page.findUnique({ where: { id: oldChild.id } })).toBeNull();
    expect(await db.page.findUnique({ where: { id: fresh.id } })).not.toBeNull();
    expect(await db.page.findUnique({ where: { id: alive.id } })).not.toBeNull();

    await db.workspace.delete({ where: { id: ws.id } });
    await db.user.delete({ where: { id: user.id } });
  });

  it('räumt den Lernstand gelöschter Karteikarten auf, aber nicht sofort', async () => {
    const s = Date.now();
    const user = await db.user.create({
      data: { email: `k-${s}@test.local`, name: 'K', passwordHash: 'x' },
    });
    const ws = await db.workspace.create({ data: { name: 'Karten' } });
    const page = await db.page.create({
      data: {
        workspaceId: ws.id,
        position: 'a0',
        ownerId: user.id,
        createdById: user.id,
        lastEditedById: user.id,
        blocks: { create: { id: 'da', type: 'details', position: 0 } },
      },
    });
    const longAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    const state = (blockId: string, lastReview: Date) => ({
      userId: user.id,
      pageId: page.id,
      blockId,
      lastReview,
      due: new Date(),
      fsrs: {},
    });
    await db.cardState.createMany({
      data: [state('da', longAgo), state('weg-alt', longAgo), state('weg-neu', new Date())],
    });
    await runMaintenance(db);
    const left = await db.cardState.findMany({
      where: { userId: user.id },
      orderBy: { blockId: 'asc' },
    });
    expect(left.map((c) => c.blockId)).toEqual(['da', 'weg-neu']);
    await db.workspace.delete({ where: { id: ws.id } });
    await db.user.delete({ where: { id: user.id } });
  });

  it('löscht Workspaces 30 Tage nach dem Löschen endgültig, samt Dateien', async () => {
    const s = Date.now();
    const files = await mkdtemp(join(tmpdir(), 'jotion-files-'));
    const user = await db.user.create({
      data: { email: `w-${s}@test.local`, name: 'W', passwordHash: 'x' },
    });
    const longAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    const old = await db.workspace.create({
      data: { name: 'alt', deletedAt: longAgo, members: { create: { userId: user.id } } },
    });
    const recent = await db.workspace.create({ data: { name: 'neu', deletedAt: new Date() } });
    const alive = await db.workspace.create({ data: { name: 'lebt' } });
    await db.page.create({
      data: {
        workspaceId: old.id,
        position: 'a0',
        scope: 'TEAM',
        ownerId: user.id,
        createdById: user.id,
        lastEditedById: user.id,
        title: 'weg',
      },
    });
    for (const ws of [old, recent]) {
      await mkdir(join(files, ws.id), { recursive: true });
      await writeFile(join(files, ws.id, 'a.png'), 'x');
    }
    // Datei einer Seite, die vorher in einen anderen Workspace umgezogen ist
    const left = await db.workspace.create({
      data: { name: 'verlassen', deletedAt: longAgo, members: { create: { userId: user.id } } },
    });
    const movedKey = `${left.id}/umgezogen.png`;
    await mkdir(join(files, left.id), { recursive: true });
    await writeFile(join(files, movedKey), 'x');
    await writeFile(join(files, left.id, 'rest.png'), 'x');
    await db.file.create({
      data: {
        workspaceId: alive.id,
        uploadedById: user.id,
        storageKey: movedKey,
        mime: 'image/png',
        size: 1,
        sha256: 'x',
      },
    });

    const result = await runMaintenance(db, new Date(), { filesDir: files });
    expect((await stat(join(files, movedKey))).isFile()).toBe(true);
    await expect(stat(join(files, left.id, 'rest.png'))).rejects.toThrow();
    expect(result.purgedWorkspaces).toBeGreaterThanOrEqual(1);
    expect(await db.workspace.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await db.page.count({ where: { workspaceId: old.id } })).toBe(0);
    expect(await db.workspace.findUnique({ where: { id: recent.id } })).not.toBeNull();
    await expect(stat(join(files, old.id))).rejects.toThrow();
    expect((await stat(join(files, recent.id))).isDirectory()).toBe(true);

    await db.workspace.deleteMany({ where: { id: { in: [recent.id, alive.id] } } });
    await db.user.delete({ where: { id: user.id } });
    await rm(files, { recursive: true, force: true });
  });

  it('lässt die private Ablage in Ruhe und räumt nur die gelöschter Konten auf', async () => {
    const s = Date.now();
    const files = await mkdtemp(join(tmpdir(), 'jotion-files-'));
    const longAgo = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
    const user = (key: string, deletedAt: Date | null) =>
      db.user.create({
        data: { email: `${key}-${s}@test.local`, name: key, passwordHash: 'x', deletedAt },
      });
    const [alive, gone, justGone] = await Promise.all([
      user('da', null),
      user('weg', longAgo),
      user('eben', new Date()),
    ]);
    const ws = await db.workspace.create({ data: { name: 'Ablage' } });
    await mkdir(join(files, ws.id, 'thumbs'), { recursive: true });
    const file = async (name: string, shelfUserId: string | null) => {
      const storageKey = `${ws.id}/${name}.png`;
      await writeFile(join(files, storageKey), 'x');
      await writeFile(join(files, ws.id, 'thumbs', `${name}.webp`), 'x');
      return db.file.create({
        data: {
          workspaceId: ws.id,
          storageKey,
          mime: 'image/png',
          size: 1,
          sha256: 'x',
          uploadedById: alive.id,
          shelfUserId,
          createdAt: longAgo,
        },
      });
    };
    const kept = await file('ablage', alive.id);
    // Auf keiner Seite und in keiner Ablage: kann noch in einer alten Version stehen
    const loose = await file('ohne-seite', null);
    const waiting = await file('frist', justGone.id);
    const old = await file('konto-weg', gone.id);
    const used = await file('konto-weg-aber-benutzt', gone.id);
    await db.page.create({
      data: {
        workspaceId: ws.id,
        position: 'a0',
        ownerId: alive.id,
        createdById: alive.id,
        lastEditedById: alive.id,
        cover: { type: 'file', fileId: used.id },
      },
    });

    const result = await runMaintenance(db, new Date(), { filesDir: files });
    expect(result.oldShelfFiles).toBe(1);
    const left = await db.file.findMany({ where: { workspaceId: ws.id } });
    expect(left.map((f) => f.id).sort()).toEqual([kept.id, loose.id, waiting.id, used.id].sort());
    for (const f of left) {
      expect((await stat(join(files, f.storageKey))).isFile()).toBe(true);
    }
    expect(left.find((f) => f.id === kept.id)?.shelfUserId).toBe(alive.id);
    expect(left.find((f) => f.id === used.id)?.shelfUserId).toBeNull();
    await expect(stat(join(files, old.storageKey))).rejects.toThrow();
    await expect(stat(join(files, ws.id, 'thumbs', 'konto-weg.webp'))).rejects.toThrow();

    await db.workspace.delete({ where: { id: ws.id } });
    await db.user.deleteMany({ where: { id: { in: [alive.id, gone.id, justGone.id] } } });
    await rm(files, { recursive: true, force: true });
  });
});
