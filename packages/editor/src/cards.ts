import type { PMJson, PmNode } from './projection';

/**
 * Karteikarten auf normalen Seiten. Als Karte zählen
 *  - Toggles: Titel = Frage, Inhalt = Antwort. Enthält ein Toggle selbst Karten, ist es ein
 *    Abschnitt (z. B. "Kapitel 1") und nur die inneren zählen.
 *  - Textzeilen "Frage :: Antwort", mit ":::" in beide Richtungen.
 * Der Lernstand hängt an der Block-ID, deshalb überlebt er Änderungen am Text.
 */
export interface Card {
  blockId: string;
  /** Rückrichtung einer ":::"-Karte (Antwort wird gefragt) */
  reverse: boolean;
  front: PMJson[];
  back: PMJson[];
}

/** Ein Knoten im Fließtext (Erwähnung, Formel) zählt beim Suchen als ein Zeichen. */
const ATOM = '\uFFFC';
const isCode = (n: PMJson) => !!n.marks?.some((m) => m.type === 'code');
const inlineLength = (n: PMJson) => (n.type === 'text' ? (n.text ?? '').length : 1);

/** Fließtext in [von, bis) ausschneiden, Formatierungen bleiben. */
function slice(nodes: PMJson[], from: number, to: number): PMJson[] {
  const out: PMJson[] = [];
  let pos = 0;
  for (const n of nodes) {
    const len = inlineLength(n);
    const a = Math.max(from - pos, 0);
    const b = Math.min(to - pos, len);
    if (b > a) out.push(n.type === 'text' ? { ...n, text: n.text!.slice(a, b) } : n);
    pos += len;
  }
  return out;
}

const hasContent = (nodes: PMJson[]) =>
  nodes.some((n) => (n.type === 'text' ? !!n.text?.trim() : n.type !== 'hardBreak'));

function splitLine(inline: PMJson[]): { front: PMJson[]; back: PMJson[]; both: boolean } | null {
  const text = inline
    .map((n) =>
      n.type === 'text'
        ? isCode(n)
          ? ATOM.repeat(n.text!.length)
          : (n.text ?? '')
        : n.type === 'hardBreak'
          ? '\n'
          : ATOM,
    )
    .join('');
  // Leerraum auf beiden Seiten, damit "std::vector" oder "::1" keine Karten werden
  const m = /\s(:::?)\s/.exec(text);
  if (!m) return null;
  const front = slice(inline, 0, m.index);
  const back = slice(inline, m.index + m[0].length, text.length);
  if (!hasContent(front) || !hasContent(back)) return null;
  return { front, back, both: m[1] === ':::' };
}

/** Block mit Inhalt: Text oder etwas, das ohne Text für sich steht (Bild, Formel ...) */
function blockHasContent(n: PMJson): boolean {
  if (n.type === 'paragraph' || n.type === 'heading') return hasContent(n.content ?? []);
  return n.content ? n.content.some(blockHasContent) : n.type !== 'horizontalRule';
}

/** Alle Karten eines Dokuments (ProseMirror-JSON aus docToJson) in Leserichtung. */
export function extractCards(doc: PMJson): Card[] {
  const seen = new Set<string>();
  const visit = (nodes: PMJson[]): Card[] => nodes.flatMap(cardsOf);
  const cardsOf = (n: PMJson): Card[] => {
    // Doppelte IDs (kurz nach dem Einfügen) nur einmal, wie in der Projektion
    const raw = typeof n.attrs?.id === 'string' ? n.attrs.id : null;
    const blockId = raw && !seen.has(raw) ? raw : null;
    if (blockId) seen.add(blockId);
    if (n.type === 'details') {
      const front = n.content?.find((c) => c.type === 'detailsSummary')?.content ?? [];
      const back = n.content?.find((c) => c.type === 'detailsContent')?.content ?? [];
      const inner = visit(back);
      if (inner.length) return inner;
      if (!blockId || !hasContent(front) || !back.some(blockHasContent)) return [];
      return [{ blockId, reverse: false, front: [{ type: 'paragraph', content: front }], back }];
    }
    if (n.type === 'paragraph' || n.type === 'heading') {
      const split = blockId ? splitLine(n.content ?? []) : null;
      if (!split) return [];
      const front: PMJson[] = [{ type: 'paragraph', content: split.front }];
      const back: PMJson[] = [{ type: 'paragraph', content: split.back }];
      const card = { blockId: blockId!, reverse: false, front, back };
      return split.both ? [card, { ...card, reverse: true, front: back, back: front }] : [card];
    }
    return n.type === 'codeBlock' ? [] : visit(n.content ?? []);
  };
  return visit(doc.content ?? []);
}

const paragraph = (text: string): PmNode => ({
  type: 'paragraph',
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});

/**
 * Neue Karte als Block. Kurze Paare aus einer Liste (line) und Karten in beide Richtungen werden
 * eine Textzeile, alles andere ein Toggle.
 */
export function cardToPm(c: {
  front: string;
  back: string;
  reverse?: boolean;
  line?: boolean;
}): PmNode {
  const front = c.front.replace(/\s+/g, ' ').trim();
  const back = c.back.replace(/\r\n?/g, '\n').trim();
  const lineOk = !/\s:::?(\s|$)/.test(` ${front}`) && (c.reverse || !back.includes('\n'));
  if ((c.line || c.reverse) && lineOk)
    return paragraph(`${front} ${c.reverse ? ':::' : '::'} ${back.replace(/\s+/g, ' ')}`);
  return {
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [{ type: 'text', text: front }] },
      { type: 'detailsContent', content: back.split('\n').map((l) => paragraph(l.trim())) },
    ],
  };
}
