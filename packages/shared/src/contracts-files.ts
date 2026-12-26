import { z } from 'zod';
import type { PageIcon } from './contracts';

/** App "Dateien": alles Hochgeladene auf sichtbaren Seiten und die eigene private Ablage. */

export const FILE_KINDS = ['image', 'video', 'audio', 'pdf', 'document', 'other'] as const;
export type FileKind = (typeof FILE_KINDS)[number];
export const FILE_SORTS = ['date', 'name', 'size'] as const;
export type FileSort = (typeof FILE_SORTS)[number];

export const FILE_NAME_MAX = 255;
export const FILE_FOLDER_NAME_MAX = 80;
/** Dateien je Schritt beim Nachladen */
export const FILES_PAGE_SIZE = 60;
/** So viele Dateien gehen gemeinsam in ein ZIP oder in den Papierkorb */
export const FILES_SELECT_MAX = 100;

const uuid = z.uuid().transform((v) => v.toLowerCase());
const ids = z
  .array(uuid)
  .min(1)
  .max(FILES_SELECT_MAX)
  .transform((v) => [...new Set(v)]);

export const fileListQuerySchema = z
  .object({
    /** Alles, nur Dateien auf Seiten oder nur die eigene Ablage */
    where: z.enum(['all', 'pages', 'shelf']).default('all'),
    /** Ordner der Ablage; "none" für Dateien ohne Ordner */
    folder: z.union([uuid, z.literal('none')]).optional(),
    /** Eine oder mehrere Arten, mit Komma getrennt */
    kind: z
      .string()
      .transform((s) => s.split(','))
      .pipe(z.array(z.enum(FILE_KINDS)))
      .optional(),
    q: z.string().trim().max(200).default(''),
    sort: z.enum(FILE_SORTS).default('date'),
    dir: z.enum(['asc', 'desc']).default('desc'),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })
  .strict();

export const fileZipQuerySchema = z
  .object({
    ids: z
      .string()
      .max(5000)
      .transform((s) => s.split(','))
      .pipe(ids),
  })
  .strict();
export const deleteFilesSchema = z.object({ ids }).strict();
export const uploadToShelfQuerySchema = z.object({ folder: uuid.optional() }).strict();

/** Dateien der Ablage umbenennen oder in einen Ordner legen (null: ohne Ordner) */
export const updateFileSchema = z
  .object({
    name: z.string().trim().min(1).max(FILE_NAME_MAX),
    folderId: uuid.nullable(),
  })
  .partial()
  .strict();
export type UpdateFileInput = z.input<typeof updateFileSchema>;

export const fileFolderSchema = z
  .object({ name: z.string().trim().min(1).max(FILE_FOLDER_NAME_MAX) })
  .strict();
export const insertFileSchema = z.object({ pageId: uuid }).strict();

/** Seite, auf der eine Datei liegt (nur für den Nutzer sichtbare) */
export interface FilePageDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  /** Block mit der Datei; null bei Datei-Spalten und Titelbildern */
  blockId: string | null;
}

export interface FileItemDto {
  id: string;
  name: string | null;
  mime: string;
  kind: FileKind;
  size: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  url: string;
  /** Liegt in der eigenen Ablage (umbenennen, ordnen und löschen möglich) */
  shelf: boolean;
  folderId: string | null;
  pages: FilePageDto[];
}

export interface FileListDto {
  items: FileItemDto[];
  /** Anfang des nächsten Schritts, null am Ende */
  next: number | null;
}

export interface FileFolderDto {
  id: string;
  name: string;
  count: number;
}

export interface FileSummaryDto {
  /** Arten mit mindestens einer Datei */
  kinds: { kind: FileKind; count: number; size: number }[];
  count: number;
  size: number;
  shelf: { count: number; size: number };
  largest: FileItemDto[];
  folders: FileFolderDto[];
  /** Grenze je Datei in Bytes (JOTION_MAX_UPLOAD_MB) */
  maxUpload: number;
}
