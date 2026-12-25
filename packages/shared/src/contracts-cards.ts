import { z } from 'zod';
import type { PageIcon } from './contracts';

/** Karteikarten: Seiten als Stapel (settings.deck), Lernstand je Nutzer und Karte. */

export const NEW_CARDS_DEFAULT = 20;
/** Höchstzahl neuer Karten je Aufruf (Eintragen und Import) */
export const CARD_IMPORT_MAX = 1000;
/** Wochen in der Statistik */
export const CARD_STATS_WEEKS = 12;

/** 1 Nochmal, 2 Schwer, 3 Gut, 4 Leicht */
export const CARD_RATINGS = [1, 2, 3, 4] as const;
export type CardRating = (typeof CARD_RATINGS)[number];

const cardText = z.string().trim().min(1).max(5000);
export const addCardsSchema = z
  .object({
    cards: z
      .array(
        z.object({ front: cardText, back: cardText, reverse: z.boolean().optional() }).strict(),
      )
      .min(1)
      .max(CARD_IMPORT_MAX),
    /** Als kurze Zeilen "Frage :: Antwort" statt als Toggles (Import) */
    lines: z.boolean().optional(),
  })
  .strict();
export type AddCardsInput = z.infer<typeof addCardsSchema>;

export const cardSessionSchema = z
  .object({
    /** Nur dieser Stapel, sonst alle */
    deck: z.uuid().optional(),
    /** Alle Karten des Stapels, auch nicht fällige (Üben ohne Wertung) */
    all: z.enum(['1']).optional(),
  })
  .strict();

export const reviewCardSchema = z
  .object({
    pageId: z.uuid(),
    blockId: z.string().min(1).max(100),
    reverse: z.boolean(),
    rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  })
  .strict();
export type ReviewCardInput = z.infer<typeof reviewCardSchema>;

export const cardSettingsSchema = z
  .object({ newPerDay: z.number().int().min(0).max(999) })
  .strict();

export interface CardDeckDto {
  pageId: string;
  title: string;
  icon: PageIcon | null;
  /** Karten eintragen und Stapel auflösen erlaubt */
  canEdit: boolean;
  total: number;
  /** Heute fällige Wiederholungen */
  due: number;
  /** Noch nie gelernt (ohne Tageslimit) */
  fresh: number;
}

export interface CardOverviewDto {
  decks: CardDeckDto[];
  newPerDay: number;
  /** So viele neue Karten sind heute noch dran */
  newLeft: number;
  /** Tage in Folge mit Wiederholungen (heute darf noch fehlen) */
  streak: number;
  /** Wiederholungen je Tag der letzten Wochen, ältester zuerst, ohne Lücken */
  days: { day: string; count: number }[];
}

/** Inhalt als ProseMirror-JSON (Knoten auf Blockebene) */
export type CardContent = Record<string, unknown>[];

export interface StudyCardDto {
  pageId: string;
  blockId: string;
  reverse: boolean;
  deck: string;
  front: CardContent;
  back: CardContent;
  isNew: boolean;
  /** Abstand in ms je Bewertung (Nochmal, Schwer, Gut, Leicht) */
  next: [number, number, number, number];
}

export interface CardSessionDto {
  cards: StudyCardDto[];
  /** Heute insgesamt offen; mehr als cards, wenn die Sitzung gekürzt ist */
  open: number;
}

export interface CardReviewDto {
  /** Zum Rückgängigmachen */
  reviewId: string;
  /** Kommt heute noch einmal */
  again: boolean;
  next: StudyCardDto['next'];
}

export interface AddCardsDto {
  added: number;
}

/** Spaltentrenner eines Exports: Angabe von Anki, sonst Tab, Semikolon oder " :: " */
function detectSeparator(lines: string[]): string {
  const names: Record<string, string> = {
    tab: '\t',
    semicolon: ';',
    comma: ',',
    pipe: '|',
    colon: ':',
    space: ' ',
  };
  for (const l of lines) {
    const m = /^#separator:(.+)$/i.exec(l.trim());
    if (m) return names[m[1]!.trim().toLowerCase()] ?? m[1]!.trim();
  }
  const body = lines.filter((l) => l.trim() && !/^#[\w ]+:/.test(l));
  return ['\t', ';', ' :: '].find((s) => body.some((l) => l.includes(s))) ?? '\t';
}

/** HTML aus Anki (Umbrüche, Fettdruck, Entities) in Text */
function plainField(raw: string): string {
  const entities: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"' };
  return raw
    .replace(/<br\s*\/?>|<\/(div|p|li)>/gi, ' ')
    .replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/&(nbsp|amp|lt|gt|quot);/g, (_m, n: string) => entities[n]!)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Felder je Datensatz; "…" am Feldanfang darf Trenner und Umbrüche enthalten */
function splitRecords(text: string, sep: string): string[][] {
  const records: string[][] = [];
  let i = 0;
  let fields: string[] = [];
  while (i < text.length) {
    let field: string | null = null;
    if (text[i] === '"') {
      const m = /"((?:[^"]|"")*)"/y;
      m.lastIndex = i;
      const q = m.exec(text);
      const end = q ? i + q[0].length : 0;
      // Nur echte Anführung, nicht ein Wort in Anführungszeichen am Anfang
      if (q && (end === text.length || text[end] === '\n' || text.startsWith(sep, end))) {
        field = q[1]!.replace(/""/g, '"');
        i = end;
      }
    }
    if (field === null) {
      const nl = text.indexOf('\n', i);
      const s = text.indexOf(sep, i);
      const lineEnd = nl < 0 ? text.length : nl;
      const end = s >= 0 && s < lineEnd ? s : lineEnd;
      field = text.slice(i, end);
      i = end;
    }
    fields.push(field);
    if (text.startsWith(sep, i)) {
      i += sep.length;
      if (i >= text.length) fields.push('');
    } else {
      i++;
      records.push(fields);
      fields = [];
    }
  }
  if (fields.length) records.push(fields);
  return records;
}

/**
 * Text aus Quizlet ("Begriff<Tab>Definition" je Zeile) oder Anki (Textexport mit #-Kopfzeilen) in
 * Karten. Zeilen ohne beide Seiten werden gezählt und ausgelassen.
 */
export function parseCardImport(input: string): {
  cards: { front: string; back: string }[];
  skipped: number;
} {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const sep = detectSeparator(lines);
  // Anki: Spalten mit Verwaltungsangaben (GUID, Notiztyp, Stapel, Tags) auslassen
  const drop = new Set<number>();
  let start = 0;
  while (start < lines.length && /^#[\w ]+:/.test(lines[start]!)) {
    const m = /^#[\w ]+ column:(\d+)/i.exec(lines[start]!);
    if (m) drop.add(Number(m[1]) - 1);
    start++;
  }
  const cards: { front: string; back: string }[] = [];
  let skipped = 0;
  for (const record of splitRecords(lines.slice(start).join('\n'), sep)) {
    if (!record.some((f) => f.trim())) continue;
    const [front, back] = record.filter((_, i) => !drop.has(i)).map(plainField);
    if (front && back) cards.push({ front, back });
    else skipped++;
  }
  return { cards, skipped };
}
