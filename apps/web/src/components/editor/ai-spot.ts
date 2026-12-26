import type { Editor, JSONContent } from '@tiptap/core';
import { Fragment, type Node as PmNode, type ResolvedPos } from '@tiptap/pm/model';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { markdownToPm, pmBlocksToMarkdown } from '@jotion/editor/markdown';
import { pageHref } from '@/lib/format';

/**
 * Stelle im Dokument, an der die KI arbeitet. Während sie schreibt, können andere (oder man selbst
 * in einem zweiten Tab) die Seite ändern. Darum merkt sie sich Blöcke per ID und den Inhalt; vor dem
 * Einsetzen wird beides geprüft, statt etwas Neueres zu überschreiben.
 */
export interface AiSpot {
  mode: 'edit' | 'write';
  /** Markierter Text, beim Schreiben der Text davor (Markdown) */
  text: string;
  /** Ersetzen verlöre nichts, was die KI nicht zurückgeben kann (Bilder, Datenbanken, …) */
  replaceable: boolean;
  /** Erster und letzter Block; innerhalb eines Textblocks derselbe samt Bereich */
  first: string;
  last: string;
  range: { from: number; to: number } | null;
  content: string;
}

/** Was Markdown und zurück übersteht */
const KEEPS = new Set(
  [
    'text paragraph heading bulletList orderedList listItem taskList taskItem blockquote codeBlock',
    'horizontalRule hardBreak callout details detailsSummary detailsContent mathInline mathBlock',
    'table tableRow tableHeader tableCell',
  ].flatMap((s) => s.split(' ')),
);
const CONTEXT_CHARS = 6000;

const isPageMention = (n: PmNode) => n.type.name === 'mention' && n.attrs.kind === 'page';
const survives = (nodes: readonly PmNode[]): boolean =>
  nodes.every((n) => (KEEPS.has(n.type.name) || isPageMention(n)) && survives(n.content.content));

/** Titel einer erwähnten Seite, damit das Modell weiß, worum es geht */
export type TitleOf = (pageId: string) => string | undefined;
const markdownOf = (nodes: JSONContent[], ws: string, titleOf: TitleOf) =>
  pmBlocksToMarkdown(nodes as never, {
    pageLink: (id) => ({ title: titleOf(id) || id, href: pageHref(ws, id) }),
  });

/** Links auf eigene Seiten wieder als Erwähnung, wie sie vorher im Text standen */
function withMentions(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((n) => {
    const href = n.marks?.find((m) => m.type === 'link')?.attrs?.href as string | undefined;
    const id = href && /^\/w\/[\w-]+\/p\/([0-9a-f-]{36})$/i.exec(href)?.[1];
    if (id) return { type: 'mention', attrs: { kind: 'page', targetId: id } };
    return n.content ? { ...n, content: withMentions(n.content) } : n;
  });
}

/** Antwort als Blöcke, ohne Bilder */
export const aiBlocks = (markdown: string): JSONContent[] =>
  withMentions(
    markdownToPm(markdown.trim(), { resolveImage: () => null }).content as JSONContent[],
  );

/** Nächste Ebene über der Auswahl, deren Kinder ganze Blöcke mit ID sind */
function blocksAround($from: ResolvedPos, $to: ResolvedPos) {
  for (let d = $from.sharedDepth($to.pos); d >= 0; d--) {
    const parent = $from.node(d);
    if (parent.isTextblock) continue;
    const nodes: PmNode[] = [];
    for (let i = $from.index(d); i <= Math.min($to.index(d), parent.childCount - 1); i++)
      nodes.push(parent.child(i));
    if (nodes.length && nodes.every((n) => n.attrs.id)) return nodes;
  }
  return null;
}

/** Auswahl (oder Cursor) als Arbeitsstelle; null, wenn dort kein Block mit ID steht */
export function aiSpot(editor: Editor, ws: string, titleOf: TitleOf): AiSpot | null {
  const { doc, selection } = editor.state;
  const { $from, $to, from, to, empty } = selection;
  const nodes = blocksAround($from, $to);
  if (!nodes) return null;
  const base = {
    first: String(nodes[0]!.attrs.id),
    last: String(nodes.at(-1)!.attrs.id),
    content: JSON.stringify(nodes.map((n) => n.toJSON())),
  };
  if (empty)
    return {
      ...base,
      mode: 'write',
      text: doc.textBetween(Math.max(0, from - CONTEXT_CHARS), from, '\n'),
      replaceable: false,
      range: null,
    };
  const block = $from.parent;
  // Teil eines Textblocks: nur diesen Teil bearbeiten
  if ($from.sameParent($to) && block.isTextblock && block.attrs.id === base.first) {
    const part = block.content.cut($from.parentOffset, $to.parentOffset);
    return {
      ...base,
      mode: 'edit',
      text: markdownOf(
        [{ type: 'paragraph', content: part.toJSON() as JSONContent[] }],
        ws,
        titleOf,
      ),
      replaceable: survives(part.content),
      range: { from: from - $from.start(), to: to - $from.start() },
    };
  }
  return {
    ...base,
    mode: 'edit',
    text: markdownOf(
      nodes.map((n) => n.toJSON() as JSONContent),
      ws,
      titleOf,
    ),
    replaceable: survives(nodes),
    range: null,
  };
}

/** Stelle im heutigen Dokument; null, wenn der Inhalt sich geändert hat (nur beim Ersetzen wichtig) */
function locate(doc: PmNode, spot: AiSpot) {
  let from = -1;
  let to = -1;
  const nodes: PmNode[] = [];
  doc.descendants((n, pos, parent) => {
    if (to >= 0) return false;
    if (n.attrs.id === spot.first) {
      from = pos;
      let end = pos;
      const index = parent!.children.indexOf(n);
      for (const s of parent!.children.slice(index)) {
        nodes.push(s);
        end += s.nodeSize;
        if (s.attrs.id === spot.last) {
          to = end;
          break;
        }
      }
      return false;
    }
    return true;
  });
  if (to < 0) return null;
  return { from, to, nodes, same: JSON.stringify(nodes.map((n) => n.toJSON())) === spot.content };
}

/** Setzt den Text ein, als ein Schritt fürs Rückgängigmachen. false: die Stelle ist nicht mehr da */
export function applyAi(
  editor: Editor,
  spot: AiSpot,
  markdown: string,
  how: 'replace' | 'below',
): boolean {
  const { state } = editor;
  const at = locate(state.doc, spot);
  if (!at || !editor.isEditable) return false;
  const json = aiBlocks(markdown);
  const blocks = json.map((n) => state.schema.nodeFromJSON(n));
  if (!blocks.length) return false;
  const { tr } = state;

  if (how === 'replace') {
    if (!at.same) return false;
    if (spot.range) {
      const start = at.from + 1;
      const [from, to] = [start + spot.range.from, start + spot.range.to];
      if (blocks.length === 1 && blocks[0]!.isTextblock && at.nodes[0]!.type.name !== 'codeBlock') {
        tr.replaceWith(from, to, blocks[0]!.content);
        return finish(editor, tr, from + blocks[0]!.content.size);
      }
      // Mehrere Absätze statt eines Textstücks: Rest davor und danach bleibt als eigener Block
      const block = at.nodes[0]!;
      const rest = [
        block.content.cut(0, spot.range.from),
        block.content.cut(spot.range.to, block.content.size),
      ];
      const parts = [
        ...(rest[0]!.size ? [block.copy(rest[0]!)] : []),
        ...blocks,
        ...(rest[1]!.size ? [block.type.create({ ...block.attrs, id: null }, rest[1]!)] : []),
      ];
      return put(editor, tr, at, parts);
    }
    // Gleiche Art an gleicher Stelle behält ID, Farbe und Einzug (Kommentare hängen an der ID)
    const parts = blocks.map((b, i) => {
      const old = at.nodes[i];
      if (old?.type !== b.type) return b;
      return b.type.create(
        { ...old.attrs, ...json[i]!.attrs, id: old.attrs.id },
        b.content,
        b.marks,
      );
    });
    return put(editor, tr, at, parts);
  }

  // Leerer Absatz: hier schreiben statt darunter
  const only = at.nodes.length === 1 ? at.nodes[0]! : null;
  if (only?.type.name === 'paragraph' && !only.content.size) return put(editor, tr, at, blocks);
  return put(editor, tr, { from: at.to, to: at.to }, blocks);
}

/** Blöcke einsetzen; wo sie nicht erlaubt sind (z. B. Titel eines Toggles), dahinter eine Ebene höher */
function put(editor: Editor, tr: Transaction, at: { from: number; to: number }, blocks: PmNode[]) {
  let { from, to } = at;
  const content = Fragment.from(blocks);
  for (;;) {
    const $from = tr.doc.resolve(from);
    const $to = tr.doc.resolve(to);
    if ($from.parent.canReplace($from.index(), $to.index(), content)) break;
    if (!$from.depth) return false;
    // Beim Ersetzen würde eine Ebene höher zu viel verschwinden
    if (from !== to) return false;
    from = to = $from.after();
  }
  tr.replaceWith(from, to, content);
  return finish(editor, tr, from + content.size);
}

function finish(editor: Editor, tr: Transaction, end: number): boolean {
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(end, tr.doc.content.size)), -1));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}
