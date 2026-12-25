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
  /** Anmeldung ohne Token möglich (OAuth, für claude.ai) */
  oauth: boolean;
}

/** Anfrage eines Programms an die Zustimmungsseite (OAuth 2.1, Authorization Code mit PKCE) */
export const oauthRequestSchema = z.object({
  response_type: z.literal('code'),
  client_id: z.uuid(),
  redirect_uri: z.string().min(1).max(2000),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_challenge_method: z.literal('S256'),
  state: z.string().max(2000).optional(),
  scope: z.string().max(500).optional(),
  resource: z.string().max(2000).optional(),
});
export const oauthDecisionSchema = z
  .object({
    request: oauthRequestSchema,
    allow: z.boolean(),
    scope: z.enum(['read', 'write']).default('read'),
  })
  .strict();

export interface OAuthRequestDto {
  /** Selbst gewählter Name des Programms, nicht geprüft */
  clientName: string;
  /** Wohin die Anmeldung geht; daran erkennt man das Programm */
  redirectHost: string;
  /** Weiterleitung an ein Programm auf dem eigenen Computer */
  local: boolean;
  /** Das Programm möchte nur lesen */
  readOnly: boolean;
}
