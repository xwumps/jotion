import type { Readable } from 'node:stream';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@jotion/db';
import {
  FILES_PAGE_SIZE,
  type FileFolderDto,
  type FileItemDto,
  type FileKind,
  type FileListDto,
  type fileListQuerySchema,
  type FileSummaryDto,
  type PageSettings,
  type UpdateFileInput,
  type UploadedFileDto,
} from '@jotion/shared';
import type { z } from 'zod';
import { CollabService } from '../collab/collab.service';
import { AppError, forbidden, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { FilesService } from '../files/files.service';
import { zipFiles, zipNames } from '../files/zip';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

/** Ein ZIP ohne 64-Bit-Erweiterung fasst knapp 4 GB */
const MAX_ZIP_BYTES = 3.5 * 1024 ** 3;
const LARGEST = 5;
const MAX_FOLDERS = 200;

type Row = Omit<FileItemDto, 'createdAt' | 'url'> & { createdAt: Date };

/**
 * App "Dateien". Sichtbar ist eine Datei, wenn sie auf einer Seite liegt, die der Nutzer sehen darf
 * (Rechte wie überall über PermissionService), oder in seiner eigenen Ablage. Namen, Zahlen und
 * Größen anderer Dateien verlassen diesen Service nie.
 */
@Injectable()
export class ShelfService {
  private readonly logger = new Logger('Shelf');

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly files: FilesService,
    private readonly collab: CollabService,
  ) {}

  async list(
    user: AuthUser,
    ws: string,
    input: z.output<typeof fileListQuerySchema>,
  ): Promise<FileListDto> {
    await this.perms.requireMember(user.id, ws);
    const like = `%${input.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const where = [
      Prisma.sql`TRUE`,
      ...(input.where === 'shelf' || input.folder ? [Prisma.sql`shelf`] : []),
      ...(input.where === 'pages' ? [Prisma.sql`pages <> '[]'::jsonb`] : []),
      ...(input.folder === 'none' ? [Prisma.sql`"folderId" IS NULL`] : []),
      ...(input.folder && input.folder !== 'none'
        ? [Prisma.sql`"folderId" = ${input.folder}`]
        : []),
      ...(input.kind ? [Prisma.sql`kind = ANY(${input.kind})`] : []),
      ...(input.q
        ? [
            Prisma.sql`(jotion_unaccent(coalesce(name, '')) ILIKE jotion_unaccent(${like})
              OR EXISTS (SELECT 1 FROM jsonb_array_elements(pages) s
                          WHERE jotion_unaccent(s->>'title') ILIKE jotion_unaccent(${like})))`,
          ]
        : []),
    ];
    const dir = Prisma.raw(input.dir);
    const order = {
      date: Prisma.sql`"createdAt" ${dir}`,
      name: Prisma.sql`lower(coalesce(name, '')) ${dir}`,
      size: Prisma.sql`size ${dir}`,
    }[input.sort];
    const rows = await this.prisma.client.$queryRaw<Row[]>`
      ${visibleFiles(user.id, ws)}
      SELECT * FROM lib WHERE ${Prisma.join(where, ' AND ')}
       ORDER BY ${order}, id ${dir}
       LIMIT ${FILES_PAGE_SIZE + 1} OFFSET ${input.offset}`;
    return {
      items: rows.slice(0, FILES_PAGE_SIZE).map(toItem),
      next: rows.length > FILES_PAGE_SIZE ? input.offset + FILES_PAGE_SIZE : null,
    };
  }

  /** Belegter Platz nach Art, größte Dateien und Ordner, nur über sichtbare Dateien gerechnet */
  async summary(user: AuthUser, ws: string): Promise<FileSummaryDto> {
    await this.perms.requireMember(user.id, ws);
    const db = this.prisma.client;
    const [kinds, largest, folders] = await Promise.all([
      db.$queryRaw<
        { kind: FileKind; count: number; size: number; shelfCount: number; shelfSize: number }[]
      >`
        ${visibleFiles(user.id, ws)}
        SELECT kind, count(*)::int AS count, sum(size)::float8 AS size,
               count(*) FILTER (WHERE shelf)::int AS "shelfCount",
               coalesce(sum(size) FILTER (WHERE shelf), 0)::float8 AS "shelfSize"
          FROM lib GROUP BY kind ORDER BY sum(size) DESC, kind`,
      db.$queryRaw<Row[]>`
        ${visibleFiles(user.id, ws)}
        SELECT * FROM lib ORDER BY size DESC, id LIMIT ${LARGEST}`,
      db.$queryRaw<FileFolderDto[]>`
        SELECT o.id::text, o.name, count(f.id)::int AS count
          FROM file_folders o LEFT JOIN files f ON f.folder_id = o.id
         WHERE o.workspace_id = ${ws}::uuid AND o.user_id = ${user.id}::uuid
         GROUP BY o.id ORDER BY lower(o.name), o.id`,
    ]);
    const sum = (key: 'count' | 'size' | 'shelfCount' | 'shelfSize') =>
      kinds.reduce((n, k) => n + k[key], 0);
    return {
      kinds: kinds.map(({ kind, count, size }) => ({ kind, count, size })),
      count: sum('count'),
      size: sum('size'),
      shelf: { count: sum('shelfCount'), size: sum('shelfSize') },
      largest: largest.map(toItem),
      folders,
      maxUpload: this.files.maxUploadBytes,
    };
  }

  async zip(user: AuthUser, ws: string, ids: string[]) {
    const visible = await this.visible(user, ws, ids);
    if (visible.length !== ids.length) throw notFound('Datei');
    if (visible.reduce((n, f) => n + f.size, 0) > MAX_ZIP_BYTES)
      throw new AppError('payload_too_large', 'Zusammen zu groß für ein ZIP (höchstens 3,5 GB)');
    const media = await this.prisma.client.file.findMany({
      where: { id: { in: ids } },
      orderBy: { id: 'asc' },
    });
    const names = zipNames(media, user.locale === 'en');
    return zipFiles(
      new Map(),
      media,
      (f) => names.get(f.id)!,
      this.files,
      (m) => this.logger.warn(m),
    );
  }

  async upload(
    user: AuthUser,
    ws: string,
    folderId: string | null,
    source: Readable,
    name: string,
  ): Promise<UploadedFileDto> {
    await this.perms.requireMember(user.id, ws);
    if (folderId) await this.requireFolder(user, folderId, ws);
    return this.files.uploadAny(user, ws, source, name, { shelfUserId: user.id, folderId });
  }

  async update(user: AuthUser, id: string, input: UpdateFileInput): Promise<void> {
    const file = await this.prisma.client.file.findUnique({ where: { id } });
    if (!file || file.shelfUserId !== user.id) throw notFound('Datei');
    await this.perms.requireMember(user.id, file.workspaceId);
    if (input.folderId) await this.requireFolder(user, input.folderId, file.workspaceId);
    await this.prisma.client.file.update({
      where: { id },
      data: {
        ...(input.name !== undefined && { originalName: input.name }),
        ...(input.folderId !== undefined && { folderId: input.folderId }),
      },
    });
  }

  /**
   * Löscht Dateien aus der eigenen Ablage. Was noch auf einer Seite liegt, verschwindet nur aus der
   * Ablage, der Inhalt bleibt.
   */
  async remove(user: AuthUser, ws: string, ids: string[]): Promise<void> {
    await this.perms.requireMember(user.id, ws);
    const gone = await this.prisma.client.$transaction(async (tx) => {
      const own = await tx.$queryRaw<{ id: string }[]>`
        SELECT id::text FROM files
         WHERE id = ANY(${ids}::uuid[]) AND workspace_id = ${ws}::uuid
           AND shelf_user_id = ${user.id}::uuid FOR UPDATE`;
      if (own.length !== ids.length) throw notFound('Datei');
      const deleted = await tx.$queryRaw<{ key: string }[]>`
        DELETE FROM files WHERE id = ANY(${ids}::uuid[]) AND NOT jotion_file_used(id)
        RETURNING storage_key AS key`;
      await tx.file.updateMany({
        where: { id: { in: ids } },
        data: { shelfUserId: null, folderId: null },
      });
      return deleted;
    });
    for (const { key } of gone) await this.files.deleteStored(key);
  }

  /** Hängt eine sichtbare Datei als Block ans Ende einer Seite, die der Nutzer bearbeiten darf. */
  async insert(user: AuthUser, id: string, pageId: string): Promise<void> {
    const { page } = await this.perms.requireEditablePage(user.id, pageId);
    const [file] = await this.visible(user, page.workspaceId, [id]);
    if (!file) throw notFound('Datei');
    const settings = page.settings as PageSettings | null;
    if ((page.kind !== 'PAGE' && page.kind !== 'DATABASE_ROW') || settings?.board)
      throw new AppError('bad_request', 'Dateien lassen sich nur in Seiten mit Text einfügen');
    if (settings?.locked) throw forbidden('Seite ist gesperrt');
    const media = ['image', 'video', 'audio', 'pdf'].includes(file.kind);
    await this.collab.appendBlocks(
      page.id,
      [
        {
          type: media ? file.kind : 'file',
          attrs: {
            src: `/api/files/${file.id}`,
            name: file.name,
            size: file.size,
            mime: file.mime,
          },
        },
      ],
      user.id,
    );
  }

  async createFolder(user: AuthUser, ws: string, name: string): Promise<FileFolderDto> {
    await this.perms.requireMember(user.id, ws);
    const db = this.prisma.client;
    if ((await db.fileFolder.count({ where: { workspaceId: ws, userId: user.id } })) >= MAX_FOLDERS)
      throw new AppError('validation_failed', `Höchstens ${MAX_FOLDERS} Ordner`);
    const folder = await db.fileFolder
      .create({ data: { workspaceId: ws, userId: user.id, name } })
      .catch(folderTaken);
    return { id: folder.id, name: folder.name, count: 0 };
  }

  async renameFolder(user: AuthUser, id: string, name: string): Promise<void> {
    await this.requireFolder(user, id);
    await this.prisma.client.fileFolder
      .update({ where: { id }, data: { name } })
      .catch(folderTaken);
  }

  /** Die Dateien darin bleiben in der Ablage, dann ohne Ordner */
  async deleteFolder(user: AuthUser, id: string): Promise<void> {
    await this.requireFolder(user, id);
    await this.prisma.client.fileFolder.delete({ where: { id } });
  }

  // -------------------------------------------------------------- Helfer

  private async visible(user: AuthUser, ws: string, ids: string[]): Promise<Row[]> {
    await this.perms.requireMember(user.id, ws);
    return this.prisma.client.$queryRaw<Row[]>`
      ${visibleFiles(user.id, ws)} SELECT * FROM lib WHERE id = ANY(${ids}::text[])`;
  }

  private async requireFolder(user: AuthUser, id: string, ws?: string): Promise<void> {
    const folder = await this.prisma.client.fileFolder.findUnique({ where: { id } });
    if (!folder || folder.userId !== user.id || (ws && folder.workspaceId !== ws))
      throw notFound('Ordner');
    await this.perms.requireMember(user.id, folder.workspaceId);
  }
}

const folderTaken = (err: unknown): never => {
  if ((err as { code?: string }).code === 'P2002')
    throw new AppError('conflict', 'Diesen Ordner gibt es schon');
  throw err;
};

const toItem = (r: Row): FileItemDto => ({
  ...r,
  createdAt: r.createdAt.toISOString(),
  url: `/api/files/${r.id}`,
});

/**
 * WITH-Teil: `lib` sind alle Dateien, die der Nutzer sehen darf, mit ihren sichtbaren Seiten.
 * Quellen sind Blöcke (auch Whiteboards), Datei-Spalten und Titelbilder. Icons bleiben außen vor.
 */
const visibleFiles = (userId: string, ws: string) => Prisma.sql`
  WITH refs AS MATERIALIZED (
    SELECT r.target_id AS file_id, r.page_id, r.block_id
      FROM files f JOIN block_references r ON r.target_id = f.id AND r.target_type = 'file'
     WHERE f.workspace_id = ${ws}::uuid
    UNION ALL
    SELECT (e->>'fileId')::uuid, v.row_id, NULL
      FROM databases d
      JOIN db_properties c ON c.database_id = d.id AND c.type = 'files'
      JOIN property_values v ON v.property_id = c.id
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(v.v_json) = 'array' THEN v.v_json ELSE '[]'::jsonb END) e
     WHERE d.workspace_id = ${ws}::uuid AND e->>'type' = 'file'
    UNION ALL
    SELECT (p.cover->>'fileId')::uuid, p.id, NULL
      FROM pages p WHERE p.workspace_id = ${ws}::uuid AND p.cover->>'type' = 'file'
  ), seen AS MATERIALIZED (
    SELECT p.id, p.title, p.icon, p.last_edited_at
      FROM pages p
     WHERE p.id IN (SELECT page_id FROM refs) AND p.workspace_id = ${ws}::uuid
       AND p.deleted_at IS NULL AND p.kind IN ('PAGE', 'DATABASE', 'DATABASE_ROW')
       AND NOT EXISTS (SELECT 1 FROM pages t WHERE t.kind = 'ROW_TEMPLATE' AND t.path @> p.path)
       AND ${PermissionService.visibleSql(userId)}
  ), used AS (
    SELECT r.file_id, jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'icon', s.icon,
             'blockId', r.block_id) ORDER BY s.last_edited_at DESC, s.id) AS pages
      FROM (SELECT DISTINCT ON (file_id, page_id) * FROM refs ORDER BY file_id, page_id, block_id) r
      JOIN seen s ON s.id = r.page_id
     GROUP BY r.file_id
  ), lib AS (
    SELECT f.id::text, f.original_name AS name, f.mime, f.size, f.width, f.height,
           f.created_at AS "createdAt",
           f.shelf_user_id IS NOT DISTINCT FROM ${userId}::uuid AS shelf,
           CASE WHEN f.shelf_user_id = ${userId}::uuid THEN f.folder_id::text END AS "folderId",
           coalesce(u.pages, '[]'::jsonb) AS pages,
           CASE
             WHEN f.mime LIKE 'image/%' THEN 'image'
             WHEN f.mime LIKE 'video/%' THEN 'video'
             WHEN f.mime LIKE 'audio/%' THEN 'audio'
             WHEN f.mime = 'application/pdf' THEN 'pdf'
             WHEN f.mime LIKE 'text/%' OR f.mime LIKE '%officedocument%'
               OR f.mime LIKE '%opendocument%' OR f.mime = 'application/epub+zip' THEN 'document'
             ELSE 'other'
           END AS kind
      FROM files f LEFT JOIN used u ON u.file_id = f.id
     WHERE f.workspace_id = ${ws}::uuid
       AND (u.file_id IS NOT NULL OR f.shelf_user_id = ${userId}::uuid)
  )`;
