import type { CardContent, StudyCardDto } from '@jotion/shared';

/** Lernspiele mit Karteikarten (rein, für Tests). Sie zählen nicht als Wiederholung. */
export const GAME_MODES = ['quiz', 'type', 'match'] as const;
export type GameMode = (typeof GAME_MODES)[number];
/** Fragen je Runde und Paare je Zuordnen-Spiel */
export const ROUND = 15;
export const PAIRS = 6;
/** So viele verschiedene Antworten braucht ein Spiel mindestens */
export const MIN_CARDS: Record<GameMode, number> = { quiz: 3, type: 1, match: 3 };

export interface GameCard {
  card: StudyCardDto;
  front: string;
  back: string;
}

/** Text einer Kartenseite; leer, wenn sie etwas enthält, das sich nicht als Text zeigen lässt */
export function plainText(content: CardContent): string {
  let whole = true;
  const read = (n: Record<string, unknown>): string => {
    if (n.type === 'text') return String(n.text ?? '');
    if (n.type === 'hardBreak') return ' ';
    const kids = n.content as Record<string, unknown>[] | undefined;
    if (!kids?.length) {
      if (n.type !== 'paragraph') whole = false;
      return '';
    }
    return kids.map(read).join(n.type === 'paragraph' || n.type === 'heading' ? '' : ' ');
  };
  const text = content.map(read).join(' ').replace(/\s+/g, ' ').trim();
  return whole ? text : '';
}

export function shuffle<T>(list: readonly T[], random = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/[„“”"'’‚‘`´.,;:!?()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Spielbare Karten: Text auf beiden Seiten, jede Antwort und jede Frage nur einmal */
export function gameCards(cards: StudyCardDto[], mode: GameMode): GameCard[] {
  const fronts = new Set<string>();
  const backs = new Set<string>();
  const out: GameCard[] = [];
  // Hin- und Rückrichtung gleichzeitig verrieten sich gegenseitig die Antwort
  const list = mode === 'match' ? cards.filter((c) => !c.reverse) : cards;
  for (const card of list) {
    const front = plainText(card.front);
    const back = plainText(card.back);
    // Zu lange Texte passen auf keine Kachel und tippt niemand ab
    if (!front || !back || back.length > (mode === 'quiz' ? 200 : 80)) continue;
    if (mode === 'match' && front.length > 120) continue;
    if (backs.has(fold(back)) || fronts.has(fold(front))) continue;
    fronts.add(fold(front));
    backs.add(fold(back));
    out.push({ card, front, back });
  }
  return out;
}

/** Vier Antworten, die falschen aus demselben Stapel und möglichst ähnlich lang */
export function choices(right: GameCard, all: GameCard[], random = Math.random): string[] {
  const wrong = shuffle(
    all.filter(
      (c) => c !== right && c.front !== right.back && c.card.reverse === right.card.reverse,
    ),
    random,
  );
  const distance = (c: GameCard) =>
    (c.card.pageId === right.card.pageId ? 0 : 1000) + Math.abs(c.back.length - right.back.length);
  const near = wrong.sort((a, b) => distance(a) - distance(b)).slice(0, 6);
  return shuffle(
    [
      right.back,
      ...shuffle(near, random)
        .slice(0, 3)
        .map((c) => c.back),
    ],
    random,
  );
}

function levenshtein(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length]!;
}

/**
 * Getippte Antwort prüfen: Groß- und Kleinschreibung, Satzzeichen und Zusätze in Klammern zählen
 * nicht, bei „a / b“ genügt eine Möglichkeit. Kleine Tippfehler gelten als fast richtig.
 */
export function checkAnswer(input: string, answer: string): 'right' | 'close' | 'wrong' {
  const given = fold(input);
  if (!given) return 'wrong';
  const parts = [answer, ...answer.split(/\s*[/;|]\s*/)];
  const valid = [
    ...new Set(parts.flatMap((p) => [p, p.replace(/\([^)]*\)/g, ' ')]).map(fold)),
  ].filter(Boolean);
  if (valid.includes(given)) return 'right';
  return valid.some((v) => {
    const allowed = v.length >= 10 ? 2 : v.length >= 5 ? 1 : 0;
    // Bei Zahlen ist fast richtig falsch
    return allowed > 0 && !/\d/.test(v) && levenshtein(given, v) <= allowed;
  })
    ? 'close'
    : 'wrong';
}

/** Punkte einer richtigen Antwort: mehr, je länger die Serie */
export const points = (combo: number) => 10 + Math.min(combo, 5) * 2;

const KEY = 'jotion:card-games';
type Best = Record<string, number>;
const bestKey = (mode: GameMode, deck?: string) => `${mode}|${deck ?? 'all'}`;
function readBest(): Best {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Best | null) ?? {};
  } catch {
    return {};
  }
}
export const bestResult = (mode: GameMode, deck?: string): number | undefined =>
  readBest()[bestKey(mode, deck)];

/** Merkt sich die beste Punktzahl oder Zeit (je Browser); true, wenn es ein neuer Rekord ist */
export function saveResult(mode: GameMode, deck: string | undefined, value: number): boolean {
  const all = readBest();
  const key = bestKey(mode, deck);
  const old = all[key];
  if (old !== undefined && (mode === 'match' ? value >= old : value <= old)) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...all, [key]: value }));
  } catch {
    /* dann ohne Rekord */
  }
  return true;
}
