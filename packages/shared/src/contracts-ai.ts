import { z } from 'zod';

/** Seiteninhalt als Markdown (REST und KI-Programme) und KI-Gedächtnis */

/** Höchstlänge eines Markdown-Textes je Anfrage */
export const MARKDOWN_MAX = 1_000_000;

export const appendMarkdownSchema = z
  .object({ markdown: z.string().min(1).max(MARKDOWN_MAX) })
  .strict();
export const replaceMarkdownSchema = z
  .object({
    /** Text, der genau einmal im Markdown der Seite vorkommt */
    oldText: z.string().min(1).max(MARKDOWN_MAX),
    newText: z.string().max(MARKDOWN_MAX),
  })
  .strict();

export interface PageMarkdownDto {
  id: string;
  title: string;
  /** Inhalt ohne Titel */
  markdown: string;
  lastEditedAt: string;
}

/** Thema im KI-Gedächtnis: eine normale Seite mit Stichpunkten */
export interface AiMemoryTopicDto {
  id: string;
  title: string;
  entries: number;
  lastEditedAt: string;
}
export interface AiMemoryDto {
  /** Seite "KI-Gedächtnis", null solange sich noch nichts gemerkt wurde */
  pageId: string | null;
  topics: AiMemoryTopicDto[];
}
