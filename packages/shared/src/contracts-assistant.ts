import { z } from 'zod';

/** KI-Assistent: Anbieter, Chat und Schreibhilfe. Ohne eingerichteten Anbieter ist alles aus. */

export const AI_PROVIDER_KINDS = ['anthropic', 'openai', 'ollama'] as const;
export type AiProviderKind = (typeof AI_PROVIDER_KINDS)[number];

/** Vorgabe für die Basisadresse; frei änderbar */
export const AI_DEFAULT_URLS: Record<AiProviderKind, string> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434',
};

/** Länge einer Nachricht im Chat */
export const AI_MESSAGE_MAX = 20_000;
/** Länge eines Textes für die Schreibhilfe */
export const AI_TEXT_MAX = 50_000;
export const AI_DAILY_LIMIT_DEFAULT = 50;

const baseUrl = z
  .url({ protocol: /^https?$/ })
  .max(500)
  .transform((u) => u.replace(/\/+$/, ''));
const apiKey = z
  .string()
  .trim()
  .max(1000)
  // Steht später in einem Header: nur druckbare ASCII-Zeichen
  .regex(/^[\x21-\x7e]*$/, 'Der Schlüssel enthält ungültige Zeichen');
const connection = {
  kind: z.enum(AI_PROVIDER_KINDS),
  /** Leer: Vorgabe des Anbieters */
  baseUrl: baseUrl.optional(),
  /** Fehlt der Schlüssel, gilt der gespeicherte, solange Anbieter und Adresse gleich bleiben */
  apiKey: apiKey.optional(),
};

export const aiProviderSchema = z
  .object({ ...connection, model: z.string().trim().min(1).max(200) })
  .strict();
export const aiSharedProviderSchema = aiProviderSchema.extend({
  dailyLimit: z.number().int().min(1).max(10_000),
});
export const aiModelsSchema = z
  .object({
    ...connection,
    /** Gespeicherten Schlüssel des Anbieters für alle nehmen (nur Admins) */
    shared: z.boolean().optional(),
  })
  .strict();

/** Eingerichteter Anbieter, immer ohne Schlüssel */
export interface AiProviderDto {
  kind: AiProviderKind;
  baseUrl: string;
  model: string;
  hasKey: boolean;
}
export interface AiSharedProviderDto extends AiProviderDto {
  dailyLimit: number;
}

/** Wer die Daten bekommt */
export interface AiTargetDto {
  kind: AiProviderKind;
  host: string;
  model: string;
}
export interface AiStatusDto {
  own: AiProviderDto | null;
  /** Anbieter für alle; der eigene geht vor */
  shared: (AiTargetDto & { dailyLimit: number; usedToday: number }) | null;
  /** Gilt gerade; null: KI ist aus */
  active: AiTargetDto | null;
}

export const AI_CHAT_MODES = ['chat', 'quiz'] as const;
export type AiChatMode = (typeof AI_CHAT_MODES)[number];

export const aiCreateChatSchema = z
  .object({
    workspaceId: z.uuid(),
    mode: z.enum(AI_CHAT_MODES).default('chat'),
    pageId: z.uuid().optional(),
  })
  .strict();
export const aiRenameChatSchema = z.object({ title: z.string().trim().min(1).max(200) }).strict();
export const aiSendSchema = z
  .object({ text: z.string().trim().min(1).max(AI_MESSAGE_MAX) })
  .strict();
export const aiDecideSchema = z.object({ accept: z.boolean() }).strict();

export interface AiChatDto {
  id: string;
  title: string;
  mode: AiChatMode;
  updatedAt: string;
}
export interface AiSourceDto {
  id: string;
  title: string;
}
export interface AiActionDto {
  id: string;
  kind: 'create_page' | 'append_to_page';
  /** Titel der neuen Seite oder der Seite, an die angehängt wird */
  title: string;
  /** Oberseite der neuen Seite */
  parentTitle: string | null;
  markdown: string;
  state: 'pending' | 'done' | 'rejected';
  /** Angelegte oder ergänzte Seite */
  pageId: string | null;
}
/** stopped: angehalten; length: Längengrenze; noTools: Modell kann nicht in Seiten suchen */
export type AiNote = 'stopped' | 'length' | 'noTools' | 'failed';
export interface AiMessageDto {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources: AiSourceDto[];
  actions: AiActionDto[];
  note: AiNote | null;
}
export interface AiChatDetailDto extends AiChatDto {
  page: AiSourceDto | null;
  messages: AiMessageDto[];
}

export const AI_WRITE_TASKS = [
  'improve',
  'shorten',
  'expand',
  'simplify',
  'spelling',
  'translate',
  'custom',
  'write',
  'summarize',
  'cards',
] as const;
export type AiWriteTask = (typeof AI_WRITE_TASKS)[number];
/** Zielsprachen fürs Übersetzen */
export const AI_LANGUAGES = ['de', 'en', 'fr', 'es', 'it', 'la', 'tr', 'pl', 'uk', 'ru'] as const;

export const aiWriteSchema = z
  .object({
    task: z.enum(AI_WRITE_TASKS),
    /** Markierter Text oder bei "write" der Text vor dem Cursor */
    text: z.string().max(AI_TEXT_MAX).optional(),
    instruction: z.string().trim().min(1).max(4000).optional(),
    language: z.enum(AI_LANGUAGES).optional(),
    /** Seite für Zusammenfassung und Karteikarten */
    pageId: z.uuid().optional(),
  })
  .strict()
  .refine((v) => (v.task === 'custom' || v.task === 'write' ? !!v.instruction : true), {
    path: ['instruction'],
    message: 'Auftrag fehlt',
  })
  .refine((v) => (v.task === 'translate' ? !!v.language : true), {
    path: ['language'],
    message: 'Sprache fehlt',
  })
  .refine(
    (v) =>
      v.task === 'summarize' || v.task === 'cards'
        ? !!v.pageId
        : v.task === 'write' || !!v.text?.trim(),
    { path: ['text'], message: 'Text fehlt' },
  );
export type AiWriteInput = z.input<typeof aiWriteSchema>;

/** Gründe, die die Oberfläche übersetzt */
export const AI_ERROR_REASONS = [
  'notConfigured',
  'key',
  'limit',
  'dailyLimit',
  'model',
  'unreachable',
  'blocked',
  'timeout',
  'tooLong',
  'refused',
  'overloaded',
  'other',
] as const;
export type AiErrorReason = (typeof AI_ERROR_REASONS)[number];

/** Ereignisse einer laufenden Antwort (Server-Sent Events, ein JSON je data-Zeile) */
export type AiStreamEvent =
  | { type: 'text'; delta: string }
  /** Werkzeug läuft gerade; query bei der Suche */
  | { type: 'tool'; name: string; query?: string }
  | { type: 'source'; source: AiSourceDto }
  | { type: 'action'; action: AiActionDto }
  | { type: 'note'; note: AiNote }
  | { type: 'error'; reason: AiErrorReason; message: string }
  /** Fertig; im Chat mit der gespeicherten Antwort */
  | { type: 'done'; message?: AiMessageDto };
