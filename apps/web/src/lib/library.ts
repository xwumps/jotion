import type {
  ArticleRun,
  LibraryHighlightDto,
  LibraryItemDto,
  LibraryKind,
  LibraryStatus,
} from '@jotion/shared';
import { toolHref, type ToolColor } from './tools';

export const libraryHref = (ws: string, id: string) => `${toolHref(ws, 'library')}/${id}`;

/** Adresse ohne Leerzeichen, auch ohne https:// davor ("example.com/artikel") */
export const looksLikeUrl = (s: string) =>
  /^(https?:\/\/\S+|(?:[\w-]+\.)+[a-z]{2,}(?:[/?#]\S*)?)$/i.test(s.trim());

/** Erste http-Adresse in einem Text, ohne Satzzeichen am Ende */
export const urlIn = (text: string) =>
  /https?:\/\/[^\s<>"]+/i.exec(text)?.[0].replace(/[.,;:!?)\]]+$/, '') ?? null;

/** "video": Filme und Serien zusammen */
export type LibraryFilterKind = 'all' | 'link' | 'book' | 'video' | 'podcast';
export interface LibraryFilter {
  kind: LibraryFilterKind;
  text: string;
  tag: string | null;
  favorite: boolean;
}
export const NO_FILTER: LibraryFilter = { kind: 'all', text: '', tag: null, favorite: false };

export const kindMatches = (filter: LibraryFilterKind, kind: LibraryKind) =>
  filter === 'all' ||
  filter === kind ||
  (filter === 'video' && (kind === 'movie' || kind === 'series'));

export function filterLibrary(items: LibraryItemDto[], f: LibraryFilter): LibraryItemDto[] {
  const words = f.text.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (!kindMatches(f.kind, i.kind)) return false;
    if (f.favorite && !i.favorite) return false;
    if (f.tag && !i.tags.some((t) => t.toLowerCase() === f.tag!.toLowerCase())) return false;
    if (!words.length) return true;
    const hay = [i.title, i.author, i.siteName, i.description, i.note, ...i.tags]
      .join(' ')
      .toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Regal: Fertiges nach Abschluss, der Rest nach dem Speichern (so kommt es vom Server) */
export function shelf(items: LibraryItemDto[], status: LibraryStatus): LibraryItemDto[] {
  const list = items.filter((i) => i.status === status);
  return status === 'done'
    ? list.sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? ''))
    : list;
}

/** Alle Schlagworte, die häufigsten zuerst */
export function libraryTags(items: LibraryItemDto[]): string[] {
  const count = new Map<string, { tag: string; n: number }>();
  for (const tag of items.flatMap((i) => i.tags)) {
    const entry = count.get(tag.toLowerCase());
    if (entry) entry.n++;
    else count.set(tag.toLowerCase(), { tag, n: 1 });
  }
  return [...count.values()]
    .sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag))
    .map((x) => x.tag);
}

const COLORS: ToolColor[] = ['blue', 'green', 'orange', 'purple', 'pink', 'red', 'brown', 'yellow'];
/** Feste Farbe für Einträge ohne Bild */
export function coverColor(title: string): string {
  let h = 0;
  for (const c of title) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return `var(--c-${COLORS[h % COLORS.length]})`;
}

export interface ArticlePiece extends ArticleRun {
  /** Markierung, zu der das Stück gehört */
  mark?: string;
}
type Mark = Pick<LibraryHighlightDto, 'id' | 'start' | 'end'>;

/** Zerlegt die Textstücke eines Blocks an den Grenzen der Markierungen */
export function markRuns(runs: ArticleRun[], marks: Mark[]): ArticlePiece[] {
  if (!marks.length) return runs;
  const out: ArticlePiece[] = [];
  let at = 0;
  for (const run of runs) {
    const end = at + run.s.length;
    const cuts = [
      ...new Set(
        [at, end, ...marks.flatMap((m) => [m.start, m.end])].filter((c) => c >= at && c <= end),
      ),
    ].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [from, to] = [cuts[i]!, cuts[i + 1]!];
      const mark = marks.find((m) => m.start <= from && m.end >= to)?.id;
      out.push({ ...run, s: run.s.slice(from - at, to - at), ...(mark ? { mark } : {}) });
    }
    at = end;
  }
  return out;
}

export interface TextSpot {
  block: number;
  start: number;
  end: number;
}

/** Auswahl im Artikel als Stellen je Block (`data-block`), ohne Leerraum am Rand */
export function selectionSpots(root: HTMLElement, range: Range): TextSpot[] {
  const spots: TextSpot[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('[data-block]')) {
    if (!range.intersectsNode(el)) continue;
    const text = el.textContent ?? '';
    const offset = (node: Node, at: number) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.setEnd(node, at);
      return r.toString().length;
    };
    let start = el.contains(range.startContainer)
      ? offset(range.startContainer, range.startOffset)
      : 0;
    let end = el.contains(range.endContainer)
      ? offset(range.endContainer, range.endOffset)
      : text.length;
    while (start < end && /\s/.test(text[start]!)) start++;
    while (end > start && /\s/.test(text[end - 1]!)) end--;
    if (end > start) spots.push({ block: Number(el.dataset.block), start, end });
  }
  return spots;
}
