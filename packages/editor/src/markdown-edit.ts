import * as Y from 'yjs';
import { DOC_FRAGMENT } from './constants';
import { pmBlocksToMarkdown, type ExportOptions } from './markdown';
import { buildYNode, yNodeToJson, type PmNode } from './projection';

/**
 * Seiteninhalt als Markdown lesen und gezielt ändern, direkt auf dem Yjs-Dokument (serverseitig,
 * ohne Editor). Geändert wird nur, was sich wirklich unterscheidet: Alle anderen Blöcke, ihre IDs,
 * Farben und gleichzeitige Eingaben anderer Personen bleiben erhalten.
 */
export class MarkdownEditError extends Error {
  constructor(
    readonly reason: 'not_found' | 'ambiguous' | 'unsupported',
    message: string,
  ) {
    super(message);
    this.name = 'MarkdownEditError';
  }
}

export interface MarkdownEditOptions extends ExportOptions {
  newId: () => string;
  /** Markdown in Blöcke (mit aufgelösten Links); Vorgabe des Aufrufers */
  parse: (markdown: string) => PmNode[];
}

type Parent = Y.XmlFragment | Y.XmlElement;

const elements = (p: Parent) =>
  p.toArray().filter((c): c is Y.XmlElement => c instanceof Y.XmlElement);
const json = (el: Y.XmlElement) => yNodeToJson(el)[0] as PmNode;

// ---------------------------------------------------------------- Lesen

interface Segment {
  parent: Parent;
  el: Y.XmlElement;
  /** Bereich im gesamten Markdown [start, end) */
  start: number;
  end: number;
}

/** Spalten haben in Markdown keine Entsprechung: ihre Blöcke zählen einzeln. */
const TRANSPARENT = new Set(['columnList', 'column']);
const GAP = '\n\n';

function segments(doc: Y.Doc, o: ExportOptions): { text: string; list: Segment[] } {
  let text = '';
  const list: Segment[] = [];
  const visit = (parent: Parent) => {
    for (const el of elements(parent)) {
      if (TRANSPARENT.has(el.nodeName)) {
        visit(el);
        continue;
      }
      const md = pmBlocksToMarkdown([json(el)], o);
      if (!md) continue;
      if (text) text += GAP;
      list.push({ parent, el, start: text.length, end: text.length + md.length });
      text += md;
    }
  };
  visit(doc.getXmlFragment(DOC_FRAGMENT));
  return { text, list };
}

/** Inhalt des Dokuments als Markdown (ohne Titel). */
export const docToMarkdown = (doc: Y.Doc, o: ExportOptions = {}): string => segments(doc, o).text;

// ---------------------------------------------------------------- Anhängen

const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);
const isEmptyParagraph = (el: Y.XmlElement) =>
  el.nodeName === 'paragraph' && !yNodeToJson(el)[0]!.content?.length;

/**
 * Blöcke ans Ende hängen, vor leere Absätze am Schluss (dort steht oft gerade ein Cursor).
 * Eine Liste am Ende wird von einer gleichartigen Liste fortgesetzt.
 */
export function appendBlocks(doc: Y.Doc, nodes: PmNode[], newId: () => string): void {
  if (!nodes.length) return;
  doc.transact(() => {
    const frag = doc.getXmlFragment(DOC_FRAGMENT);
    const all = frag.toArray();
    let at = all.length;
    while (at > 0 && all[at - 1] instanceof Y.XmlElement && isEmptyParagraph(all[at - 1] as never))
      at--;
    const last = all[at - 1];
    let rest = nodes;
    const first = nodes[0]!;
    if (last instanceof Y.XmlElement && last.nodeName === first.type && LISTS.has(first.type)) {
      last.push((first.content ?? []).map((n) => buildYNode(n, newId)));
      rest = nodes.slice(1);
    }
    if (rest.length)
      frag.insert(
        at,
        rest.map((n) => buildYNode(n, newId)),
      );
  }, 'jotion-server');
}

// ---------------------------------------------------------------- Ersetzen

/** Attribute, die Markdown ausdrückt. Alle anderen (Farbe, Breite, ID …) bleiben unangetastet. */
const MANAGED: Record<string, string[]> = {
  heading: ['level'],
  orderedList: ['start'],
  codeBlock: ['language'],
  taskItem: ['checked'],
  callout: ['icon'],
  image: ['src', 'caption'],
  detailsSummary: ['level'],
  mathBlock: ['latex'],
  tab: ['title'],
  countdown: ['title', 'date', 'time', 'color'],
  progress: ['title', 'value', 'mode', 'shape', 'color'],
  quizAnswer: ['correct'],
};
const QUIZ_PARTS = ['quizQuestion', 'quizAnswer', 'quizExplanation'];
const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'detailsSummary', ...QUIZ_PARTS]);
/** Teile größerer Blöcke: zählen beim Vergleich immer mit, auch wenn sie leer sind */
const PARTS = new Set([
  'tableRow',
  'tableCell',
  'tableHeader',
  'detailsSummary',
  'detailsContent',
  'tab',
  ...QUIZ_PARTS,
]);
/** Blöcke, von denen in Markdown nur ein Link übrig bleibt */
const REDUCED = new Set([
  'subpage',
  'pageLink',
  'database',
  'video',
  'audio',
  'file',
  'pdf',
  'bookmark',
  'embed',
]);

/** Markdown eines Knotens in seinem Umfeld, zum Vergleich von altem und neuem Stand */
function keyOf(n: PmNode, parentType: string, o: ExportOptions): string {
  switch (n.type) {
    case 'listItem':
    case 'taskItem':
      return pmBlocksToMarkdown([{ type: parentType, content: [n] }], o);
    case 'tableRow':
      return pmBlocksToMarkdown([{ type: 'table', content: [n] }], o);
    case 'tableCell':
    case 'tableHeader':
      return pmBlocksToMarkdown(
        [{ type: 'table', content: [{ type: 'tableRow', content: [n] }] }],
        o,
      );
    case 'detailsSummary':
    case 'detailsContent':
      return pmBlocksToMarkdown([{ type: 'details', content: [n] }], o);
    case 'tab':
      return pmBlocksToMarkdown([{ type: 'tabs', content: [n] }], o);
    case 'quizQuestion':
    case 'quizAnswer':
    case 'quizExplanation':
      return pmBlocksToMarkdown([{ type: 'quiz', content: [n] }], o);
    default:
      return pmBlocksToMarkdown([n], o);
  }
}

const unsupported = (message: string) => new MarkdownEditError('unsupported', message);

/** Verhindert, dass beim Ersetzen Blöcke verschwinden, die Markdown nicht abbildet. */
function assertRemovable(n: PmNode, replacement: string, o: ExportOptions): void {
  const md = pmBlocksToMarkdown([n], o);
  if (REDUCED.has(n.type)) {
    const target = /\(([^()]*)\)$|^<(.*)>$/.exec(md);
    const href = target?.[1] ?? target?.[2];
    if (href && replacement.includes(href))
      throw unsupported(
        'Dieser Block (Datei, Unterseite, Datenbank oder Einbettung) lässt sich nicht als Text ändern. Bitte nur den Text daneben ersetzen.',
      );
  }
  for (const c of n.content ?? []) {
    if (c.type === 'text' || PARTS.has(c.type)) {
      assertRemovable(c, replacement, o);
      continue;
    }
    const block = c.attrs?.id !== undefined || c.type === 'syncedBlock';
    if (block && c.type !== 'paragraph' && !LISTS.has(c.type) && !/Item$/.test(c.type))
      if (!pmBlocksToMarkdown([c], o))
        throw unsupported(
          'Der Abschnitt enthält Inhalte, die Markdown nicht abbildet. Bitte ein kürzeres Textstück ersetzen.',
        );
    assertRemovable(c, replacement, o);
  }
}

/** Paare gleicher Schlüssel in gleicher Reihenfolge (längste gemeinsame Teilfolge). */
function commonPairs(a: string[], b: string[]): [number, number][] {
  const out: [number, number][] = [];
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) out.push([p, p++]);
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const n = a.length - p - s;
  const m = b.length - p - s;
  if (n && m && n * m <= 1_000_000) {
    const len = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        len[i]![j] =
          a[p + i] === b[p + j]
            ? len[i + 1]![j + 1]! + 1
            : Math.max(len[i + 1]![j]!, len[i]![j + 1]!);
    for (let i = 0, j = 0; i < n && j < m;)
      if (a[p + i] === b[p + j]) out.push([p + i++, p + j++]);
      else if (len[i + 1]![j]! >= len[i]![j + 1]!) i++;
      else j++;
  }
  for (let k = s; k > 0; k--) out.push([a.length - k, b.length - k]);
  return out;
}

/** Kinder eines Knotens auf den neuen Stand bringen: gleiche Blöcke bleiben unberührt. */
function syncBlocks(
  parent: Parent,
  oldEls: Y.XmlElement[],
  next: PmNode[],
  o: MarkdownEditOptions,
): void {
  const type = parent instanceof Y.XmlElement ? parent.nodeName : 'doc';
  const pairs = commonPairs(
    oldEls.map((e) => keyOf(json(e), type, o)),
    next.map((n) => keyOf(n, type, o)),
  );
  // Zwischen zwei gleichen Blöcken: gleiche Typen anpassen, den Rest einfügen und löschen
  let i = 0;
  let j = 0;
  for (const [a, b] of [...pairs, [oldEls.length, next.length] as const]) {
    const oldMid = oldEls.slice(i, a);
    const newMid = next.slice(j, b);
    let k = 0;
    while (k < oldMid.length && k < newMid.length && oldMid[k]!.nodeName === newMid[k]!.type) {
      morph(oldMid[k]!, newMid[k]!, o);
      k++;
    }
    const removed = oldMid.slice(k);
    const added = newMid.slice(k);
    const replacement = pmBlocksToMarkdown(added, o);
    for (const el of removed) assertRemovable(json(el), replacement, o);
    if (added.length) {
      const all = parent.toArray();
      const before = oldEls[i + k - 1];
      const at = before ? all.indexOf(before) + 1 : oldEls[0] ? all.indexOf(oldEls[0]) : all.length;
      parent.insert(
        at,
        added.map((n) => buildYNode(n, o.newId)),
      );
    }
    for (const el of removed) parent.delete(parent.toArray().indexOf(el), 1);
    i = a + 1;
    j = b + 1;
  }
}

function morph(el: Y.XmlElement, next: PmNode, o: MarkdownEditOptions): void {
  for (const name of MANAGED[next.type] ?? []) {
    const v = next.attrs?.[name];
    const old = el.getAttribute(name) as unknown;
    if (v === undefined || v === null) {
      if (old !== undefined && old !== null) el.removeAttribute(name);
    } else if (old !== v) el.setAttribute(name, v as string);
  }
  if (TEXTBLOCKS.has(next.type)) {
    syncInline(el, next.content ?? [], o);
    return;
  }
  const kids = elements(el).filter(
    (c) => PARTS.has(c.nodeName) || keyOf(json(c), el.nodeName, o) !== '',
  );
  syncBlocks(el, kids, next.content ?? [], o);
}

// ---------------------------------------------------------------- Fließtext

const MARKS = ['bold', 'italic', 'strike', 'code'];

interface Unit {
  /** Zeichen oder Markdown eines Elements (Erwähnung, Umbruch, Formel) */
  text: string;
  /** Formatierungen, die Markdown kennt */
  marks: string;
  node: PmNode;
  /** nur im alten Stand: Fundstelle */
  child?: Y.XmlText | Y.XmlElement;
  offset?: number;
}

function units(nodes: PmNode[], o: ExportOptions, child?: Y.XmlText | Y.XmlElement): Unit[] {
  const out: Unit[] = [];
  let offset = 0;
  for (const node of nodes) {
    if (node.type !== 'text') {
      const text = pmBlocksToMarkdown([{ type: 'paragraph', content: [node] }], o);
      out.push({ text: text || node.type, marks: '', node, child });
      continue;
    }
    const marks = (node.marks ?? [])
      .filter((m) => MARKS.includes(m.type) || m.type === 'link')
      .map((m) => (m.type === 'link' ? `link:${String(m.attrs?.href)}` : m.type))
      .sort()
      .join('|');
    for (const ch of node.text ?? '') {
      out.push({ text: ch, marks, node, child, offset });
      offset += ch.length;
    }
  }
  return out;
}

/** Wie viele neue Einheiten entsprechen der alten? 0 = verschieden (dir: Blickrichtung). */
function matches(old: Unit, next: Unit[], at: number, dir: 1 | -1): number {
  const n = next[at];
  if (!n) return 0;
  const oldText = old.node.type === 'text';
  if (oldText !== (n.node.type === 'text')) {
    if (oldText) return 0;
    // Erwähnung von Personen steht im Markdown als "@Name"
    const chars = [...old.text];
    const from = dir === 1 ? at : at - chars.length + 1;
    if (from < 0) return 0;
    const same = chars.every(
      (c, i) => next[from + i]?.node.type === 'text' && next[from + i]!.text === c,
    );
    return same ? chars.length : 0;
  }
  return n.text === old.text && n.marks === old.marks ? 1 : 0;
}

function syncInline(el: Y.XmlElement, content: PmNode[], o: MarkdownEditOptions): void {
  const old = el
    .toArray()
    .filter((c) => c instanceof Y.XmlText || c instanceof Y.XmlElement)
    .flatMap((c) => units(yNodeToJson(c) as PmNode[], o, c));
  const next = units(content, o);
  let i = 0;
  let j = 0;
  for (let n; i < old.length && (n = matches(old[i]!, next, j, 1)); j += n) i++;
  let oldEnd = old.length;
  let newEnd = next.length;
  while (oldEnd > i && newEnd > j) {
    const n = matches(old[oldEnd - 1]!, next.slice(0, newEnd), newEnd - 1, -1);
    if (!n || newEnd - n < j) break;
    oldEnd--;
    newEnd -= n;
  }
  for (const u of old.slice(i, oldEnd).reverse()) {
    if (u.child instanceof Y.XmlText) u.child.delete(u.offset!, u.text.length);
    else el.delete(el.toArray().indexOf(u.child!), 1);
  }
  const added = next.slice(j, newEnd);
  if (!added.length) return;

  // Einfügestelle: im Text direkt davor, sonst im Text direkt danach, sonst ein neuer Text
  let text: Y.XmlText;
  let pos: number;
  const before = old[i - 1];
  const after = old[i];
  if (before?.child instanceof Y.XmlText) {
    text = before.child;
    pos = before.offset! + before.text.length;
  } else if (after?.child instanceof Y.XmlText) {
    text = after.child;
    pos = after.offset!;
  } else {
    text = new Y.XmlText();
    pos = 0;
    el.insert(before?.child ? el.toArray().indexOf(before.child) + 1 : 0, [text]);
  }
  for (const u of added) {
    if (u.node.type === 'text') {
      const attrs: Record<string, unknown> = {};
      for (const m of u.node.marks ?? []) attrs[m.type] = m.attrs ?? {};
      text.insert(pos, u.text, attrs);
      pos += u.text.length;
      continue;
    }
    // Element mitten im Text: den Rest des Textes dahinter weiterführen
    const tail = new Y.XmlText();
    const rest: { insert: string; attributes?: Record<string, unknown> }[] = [];
    let seen = 0;
    for (const d of text.toDelta() as { insert: string; attributes?: Record<string, unknown> }[]) {
      const part = d.insert.slice(Math.max(0, pos - seen));
      if (part) rest.push({ ...d, insert: part });
      seen += d.insert.length;
    }
    if (seen > pos) text.delete(pos, seen - pos);
    el.insert(el.toArray().indexOf(text) + 1, [buildYNode(u.node, o.newId), tail]);
    if (rest.length) tail.applyDelta(rest);
    text = tail;
    pos = 0;
  }
}

/** Reiner Text ohne Markdown-Zeichen: lässt sich direkt an Ort und Stelle ersetzen */
const PLAIN = /^[^\\`*_[\]#<>|$~@\n]*$/;
const BLOCK_START = /^\s*([-+]|\d+[.)])(\s|$)|^\s/;

/** Ersetzt in einem einzelnen Textstück; Formatierung und Block bleiben, wie sie sind. */
function replacePlain(doc: Y.Doc, oldText: string, newText: string): boolean {
  const hits: { text: Y.XmlText; at: number; code: boolean }[] = [];
  const visit = (parent: Parent) => {
    for (const c of parent.toArray()) {
      if (c instanceof Y.XmlElement) visit(c);
      else if (c instanceof Y.XmlText) {
        const s = (c.toDelta() as { insert: unknown }[])
          .map((d) => (typeof d.insert === 'string' ? d.insert : '\uFFFC'))
          .join('');
        const code = parent instanceof Y.XmlElement && parent.nodeName === 'codeBlock';
        for (let at = s.indexOf(oldText); at >= 0; at = s.indexOf(oldText, at + 1))
          hits.push({ text: c, at, code });
      }
    }
  };
  visit(doc.getXmlFragment(DOC_FRAGMENT));
  const hit = hits[0];
  if (hits.length !== 1 || !hit) return false;
  if (hit.code) {
    if (newText.includes('```')) return false;
  } else {
    if (!PLAIN.test(oldText) || !PLAIN.test(newText) || /https?:/i.test(newText)) return false;
    if (hit.at === 0 && BLOCK_START.test(newText)) return false;
    if (!newText.trim() && hit.text.length === oldText.length) return false;
  }
  let seen = 0;
  let attrs: Record<string, unknown> = {};
  for (const d of hit.text.toDelta() as {
    insert: string;
    attributes?: Record<string, unknown>;
  }[]) {
    if (hit.at < seen + d.insert.length) {
      attrs = { ...d.attributes };
      break;
    }
    seen += d.insert.length;
  }
  // Gleichen Anfang und gleiches Ende stehen lassen, damit fremde Cursor nicht springen
  let p = 0;
  while (p < oldText.length && p < newText.length && oldText[p] === newText[p]) p++;
  if (/[\uD800-\uDBFF]/.test(oldText[p - 1] ?? '')) p--;
  if (oldText.length > p) hit.text.delete(hit.at + p, oldText.length - p);
  if (newText.length > p) hit.text.insert(hit.at + p, newText.slice(p), attrs);
  return true;
}

const occurrences = (text: string, part: string): number[] => {
  const out: number[] = [];
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) out.push(at);
  return out;
};

/** Text ohne Escape-Backslashes, dazu die ursprüngliche Position jedes Zeichens */
function unescapeMd(text: string): { text: string; map: number[] } {
  let out = '';
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && /[\\`*_[\]#<>|$]/.test(text[i + 1] ?? '')) i++;
    map.push(i);
    out += text[i];
  }
  map.push(text.length);
  return { text: out, map };
}

/**
 * Ersetzt genau eine Fundstelle von oldText im Markdown der Seite durch newText (Markdown).
 * Wirft MarkdownEditError, wenn der Text fehlt, mehrfach vorkommt oder sich der Abschnitt nicht
 * verlustfrei ändern lässt; das Dokument bleibt dann unverändert.
 */
export function replaceMarkdown(
  doc: Y.Doc,
  oldText: string,
  newText: string,
  o: MarkdownEditOptions,
): void {
  const { text, list } = segments(doc, o);
  let hits = occurrences(text, oldText).map((at) => [at, at + oldText.length] as const);
  if (!hits.length) {
    // Ohne die Backslashes vor Sonderzeichen suchen ("snake_case" statt "snake\_case")
    const plain = unescapeMd(text);
    const wanted = unescapeMd(oldText).text;
    hits = occurrences(plain.text, wanted).map((at) => {
      const from = plain.map[at]!;
      const escaped = from > 0 && text[from - 1] === '\\' && plain.map[at - 1] !== from - 1;
      const last = plain.map[at + wanted.length - 1]!;
      return [escaped ? from - 1 : from, last + 1] as const;
    });
  }
  if (!hits.length)
    throw new MarkdownEditError('not_found', 'Der Text kommt auf der Seite nicht vor');
  if (hits.length > 1)
    throw new MarkdownEditError(
      'ambiguous',
      `Der Text kommt ${hits.length}-mal vor. Bitte mehr Umgebung angeben, damit er eindeutig ist.`,
    );
  const [from, to] = hits[0]!;
  if (text.slice(from, to) === newText) return;

  // Alles in einem Schritt prüfen und erst dann ändern: ein Fehler darf nichts halb hinterlassen
  const run = (target: Y.Doc) =>
    target.transact(() => {
      if (replacePlain(target, oldText, newText)) return;
      const segs = target === doc ? list : segments(target, o).list;
      const hit = segs.filter((s) => s.start < to && s.end > from);
      const first = hit[0];
      const last = hit.at(-1);
      if (!first || !last) throw unsupported('Der Abschnitt lässt sich nicht ändern');
      if (hit.some((s) => s.parent !== first.parent))
        throw unsupported(
          'Der Text reicht über mehrere Spalten. Bitte je Spalte einzeln ersetzen.',
        );
      const old = text.slice(first.start, last.end);
      const same = pmBlocksToMarkdown(o.parse(old), o) === old;
      if (!same)
        throw unsupported(
          'Dieser Abschnitt lässt sich nicht verlustfrei als Markdown ändern. Bitte ein kürzeres Textstück ohne Formatierung ersetzen.',
        );
      const next = o.parse(
        text.slice(first.start, from) + newText + text.slice(Math.min(to, last.end), last.end),
      );
      syncBlocks(
        first.parent,
        hit.map((s) => s.el),
        next,
        o,
      );
    }, 'jotion-server');
  const probe = new Y.Doc();
  try {
    Y.applyUpdate(probe, Y.encodeStateAsUpdate(doc));
    run(probe);
  } finally {
    probe.destroy();
  }
  run(doc);
}
