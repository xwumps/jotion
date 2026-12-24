import { z } from 'zod';
import type { PageIcon } from './contracts';

/** Jotion wie ein Obsidian-Vault: Verweise, Graph, Tagesnotizen, Tags. */

// ---------- Verweise ----------
/** Textausschnitt mit hervorgehobenen Stellen [Start, Ende) */
export interface SnippetDto {
  blockId: string;
  text: string;
  highlights: [number, number][];
}

/** Fundstellen je verweisender Seite (Seiten ohne Text um den Verweis fehlen) */
export type BacklinkContextDto = Record<string, SnippetDto[]>;

/** Seite, in deren Text der Titel einer anderen steht, ohne sie zu verlinken */
export interface UnlinkedMentionDto extends SnippetDto {
  id: string;
  title: string;
  icon: PageIcon | null;
  path: string;
}

// ---------- Graph ----------
/** So viele Punkte zeigt der Graph höchstens (die am stärksten verknüpften) */
export const GRAPH_MAX_NODES = 2000;
const flag = z.stringbool().default(false);

export const graphQuerySchema = z.object({
  /** Datenbankzeilen als eigene Punkte */
  rows: flag,
  /** Nur die Umgebung dieser Seite (Zeilen sind dann immer dabei) */
  page: z.uuid().optional(),
  depth: z.coerce.number().int().min(1).max(3).default(1),
  /** Umgebung auch über Eltern und Unterseiten suchen */
  tree: flag,
});

export interface GraphNodeDto {
  id: string;
  title: string;
  /** Nur Emojis, Bilder zeigt der Graph nicht */
  emoji: string | null;
  kind: 'page' | 'database' | 'row';
  scope: 'TEAM' | 'PRIVATE';
  /** Index der Elternseite in nodes; null ohne oder mit nicht enthaltener Elternseite */
  parent: number | null;
}
export interface GraphDto {
  nodes: GraphNodeDto[];
  /** Verweise und Relationen als Paare von Indizes in nodes, je Paar einmal */
  links: [number, number][];
  /** Zahl aller passenden Seiten (größer als nodes, wenn gekürzt wurde) */
  total: number;
}

// ---------- Tagesnotizen ----------
export const journalMonthSchema = z.object({
  /** Monat des Kalenders, YYYY-MM */
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
});
/** Kalendertag, den es wirklich gibt */
export const journalDaySchema = z.iso.date();
export const journalSettingsSchema = z
  .object({
    /** Seite, deren Inhalt neue Tagesnotizen bekommen; null: leer anfangen */
    templatePageId: z.uuid().nullable(),
  })
  .strict();

export interface JournalNoteDto {
  date: string;
  pageId: string;
  title: string;
  icon: PageIcon | null;
  /** Anfang des Textes */
  excerpt: string;
}
export interface JournalDto {
  /** Tage mit Notiz im Monat und in den Wochen am Rand */
  days: string[];
  /** Neueste Notizen zuerst */
  recent: JournalNoteDto[];
  template: { id: string; title: string; icon: PageIcon | null } | null;
}
export interface JournalOpenDto {
  pageId: string;
  created: boolean;
}

// ---------- Tags ----------
export const tagPagesQuerySchema = z.object({
  /** Tag ohne Raute; Untertags zählen mit */
  tag: z.string().trim().min(1).max(100),
});
export interface TagDto {
  /** Klein geschrieben, z. B. "schule/mathe" */
  tag: string;
  label: string;
  /** Seiten mit dem Tag oder einem Untertag */
  count: number;
}
export const TAG_PAGES_MAX = 200;
