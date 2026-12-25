/** Bibliothek: Links, Bücher, Filme, Serien und Podcasts eines Nutzers, mit Lesemodus. */
import { z } from 'zod';

export const LIBRARY_KINDS = ['link', 'book', 'movie', 'series', 'podcast'] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];
/** Regale in der Reihenfolge der Oberfläche */
export const LIBRARY_STATUSES = ['active', 'later', 'done'] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

export const MAX_LIBRARY_ITEMS = 2000;
export const MAX_LIBRARY_HIGHLIGHTS = 500;
const WORDS_PER_MINUTE = 220;

/** Lesezeit in Minuten, mindestens eine */
export const readingMinutes = (words: number) => Math.max(1, Math.round(words / WORDS_PER_MINUTE));

/** Zählt Seiten (Bücher) oder Folgen (Serien, Podcasts); Links haben Prozent, Filme nichts */
export const hasLibraryTotal = (kind: LibraryKind) =>
  kind === 'book' || kind === 'series' || kind === 'podcast';

/** Fortschritt von 0 bis 1, null ohne Angabe */
export function libraryProgress(
  i: Pick<LibraryItemDto, 'kind' | 'progress' | 'total'>,
): number | null {
  if (i.kind === 'link') return i.progress / 100;
  return hasLibraryTotal(i.kind) && i.total ? Math.min(1, i.progress / i.total) : null;
}

const webUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => {
    try {
      const u = new URL(v);
      return /^https?:$/.test(u.protocol) && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'Nur Adressen mit http oder https');
const tags = z
  .array(z.string().trim().max(41))
  .max(20)
  .transform((list) => {
    const seen = new Map<string, string>();
    for (const raw of list) {
      const tag = raw.replace(/^#+/, '').trim();
      if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    }
    return [...seen.values()];
  });
const day = z.iso.date();
const count = z.number().int().min(0).max(100_000);
const fields = {
  title: z.string().trim().min(1).max(300),
  author: z.string().trim().max(200).nullable(),
  image: webUrl.nullable(),
  /** Seiten oder Folgen */
  total: count.min(1).nullable(),
  tags,
  status: z.enum(LIBRARY_STATUSES),
};

/** Ein Link braucht nur die Adresse, alles andere mindestens einen Titel */
export const createLibraryItemSchema = z.union([
  z
    .object({
      kind: z.literal('link'),
      /** Auch ohne https:// davor */
      url: z.string().trim().min(3).max(2048),
      tags: tags.optional(),
      status: fields.status.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.enum(['book', 'movie', 'series', 'podcast']),
      title: fields.title,
      author: fields.author.optional(),
      image: fields.image.optional(),
      total: fields.total.optional(),
      tags: tags.optional(),
      status: fields.status.optional(),
      /** Heute aus Sicht des Nutzers, falls gleich fertig */
      finishedOn: day.optional(),
    })
    .strict(),
]);
export type CreateLibraryItemInput = z.input<typeof createLibraryItemSchema>;

export const updateLibraryItemSchema = z
  .object({
    ...fields,
    kind: z.enum(LIBRARY_KINDS),
    progress: count,
    rating: z.number().int().min(1).max(5).nullable(),
    note: z.string().max(10_000),
    favorite: z.boolean(),
    finishedOn: day,
  })
  .partial()
  .strict();
export type UpdateLibraryItemInput = z.input<typeof updateLibraryItemSchema>;

/** Stelle im gespeicherten Artikel (Zeichen im Block) oder ein selbst getipptes Zitat */
export const createLibraryHighlightSchema = z.union([
  z
    .object({
      block: z.number().int().min(0),
      start: z.number().int().min(0),
      end: z.number().int().min(1),
    })
    .strict()
    .refine((v) => v.end > v.start, 'Leere Markierung'),
  z.object({ text: z.string().trim().min(1).max(5000) }).strict(),
]);
export type CreateLibraryHighlightInput = z.input<typeof createLibraryHighlightSchema>;

export const libraryGoalSchema = z
  .object({
    year: z.number().int().min(2000).max(2200),
    /** Bücher in diesem Jahr; null löscht das Ziel */
    target: z.number().int().min(1).max(1000).nullable(),
  })
  .strict();
export type LibraryGoalDto = { year: number; target: number };

/** Textstück mit Auszeichnung: fett, kursiv, Code, Linkziel */
export interface ArticleRun {
  s: string;
  b?: true;
  i?: true;
  c?: true;
  a?: string;
}
/**
 * Artikel als Liste einfacher Blöcke statt als HTML: Die Oberfläche baut daraus eigene Elemente,
 * fremdes Markup kommt nie im Browser an.
 */
export type ArticleBlock =
  | { k: 'p' | 'h2' | 'h3' | 'quote'; r: ArticleRun[] }
  /** Listenpunkt, n: Nummer in einer nummerierten Liste */
  | { k: 'li'; r: ArticleRun[]; n?: number }
  | { k: 'code'; r: ArticleRun[] }
  | { k: 'img'; src: string; alt: string };

/** Text eines Blocks; darauf beziehen sich die Stellen der Markierungen */
export const articleText = (b: ArticleBlock | undefined): string =>
  b && b.k !== 'img' ? b.r.map((r) => r.s).join('') : '';

export interface LibraryItemDto {
  id: string;
  kind: LibraryKind;
  url: string | null;
  title: string;
  author: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  favicon: string | null;
  status: LibraryStatus;
  /** Seiten, Folgen oder Prozent (Links) */
  progress: number;
  total: number | null;
  rating: number | null;
  tags: string[];
  note: string;
  favorite: boolean;
  /** Lesezeit des gespeicherten Artikels, null ohne Artikel */
  minutes: number | null;
  highlightCount: number;
  /** Daraus gemachte Seite, wenn es sie noch gibt */
  pageId: string | null;
  addedAt: string;
  finishedOn: string | null;
}

export interface LibraryHighlightDto {
  id: string;
  itemId: string;
  /** null: Zitat ohne Stelle im Artikel */
  block: number | null;
  start: number;
  end: number;
  text: string;
  createdAt: string;
}

export interface LibraryDto {
  items: LibraryItemDto[];
  goals: LibraryGoalDto[];
}
export interface LibraryItemDetailDto extends LibraryItemDto {
  article: ArticleBlock[] | null;
  highlights: LibraryHighlightDto[];
}
/** Antwort beim Speichern; existing: Der Link lag schon in der Bibliothek */
export interface LibrarySavedDto extends LibraryItemDto {
  existing: boolean;
}
export type LibrarySummaryDto = Record<LibraryStatus, number>;
