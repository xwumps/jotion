import { Extension, type Editor } from '@tiptap/core';
import { Fragment, type Node as PMNode, type ResolvedPos } from '@tiptap/pm/model';
import {
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type EditorState,
} from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { Mappable } from '@tiptap/pm/transform';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/**
 * Auswahl ganzer Blöcke der obersten Ebene (z. B. per Rechteckauswahl mit der Maus).
 * Kopieren, Ausschneiden und Löschen funktionieren wie bei jeder Auswahl über content()/replace().
 */
export class BlockRangeSelection extends Selection {
  constructor($from: ResolvedPos, $to: ResolvedPos) {
    super($from, $to);
  }

  override map(doc: PMNode, mapping: Mappable): Selection {
    const from = mapping.map(this.from, 1);
    const to = mapping.map(this.to, -1);
    if (from >= to) return Selection.near(doc.resolve(Math.min(from, doc.content.size)));
    return blockRangeBetween(doc, from, to) ?? Selection.near(doc.resolve(from));
  }

  override eq(other: Selection): boolean {
    return other instanceof BlockRangeSelection && other.from === this.from && other.to === this.to;
  }

  override toJSON(): { type: string; anchor: number; head: number } {
    return { type: 'jotionBlockRange', anchor: this.from, head: this.to };
  }

  static override fromJSON(doc: PMNode, json: { anchor: number; head: number }): Selection {
    return blockRangeBetween(doc, json.anchor, json.head) ?? Selection.atStart(doc);
  }

  /** Indizes der ausgewählten Blöcke (oberste Ebene) */
  blockIndices(): number[] {
    const out: number[] = [];
    const doc = this.$from.doc;
    let pos = 0;
    doc.forEach((node, offset, i) => {
      pos = offset;
      if (pos >= this.from && pos + node.nodeSize <= this.to) out.push(i);
    });
    return out;
  }
}

// Keine native Textmarkierung, die Blöcke werden per Dekoration hervorgehoben
BlockRangeSelection.prototype.visible = false;
try {
  Selection.jsonID('jotionBlockRange', BlockRangeSelection);
} catch {
  // bereits registriert (z. B. nach Hot Reload)
}

/**
 * Erzeugt eine Blockauswahl, die alle Blöcke der obersten Ebene zwischen from und to umfasst
 * (auf Blockgrenzen erweitert). null, wenn der Bereich leer ist.
 */
export function blockRangeBetween(
  doc: PMNode,
  from: number,
  to: number,
): BlockRangeSelection | null {
  const lo = Math.max(0, Math.min(from, to));
  const hi = Math.min(doc.content.size, Math.max(from, to));
  let start = -1;
  let end = -1;
  doc.forEach((node, offset) => {
    const nodeEnd = offset + node.nodeSize;
    if (nodeEnd > lo && offset < hi) {
      if (start < 0) start = offset;
      end = nodeEnd;
    }
  });
  if (start < 0 || end <= start) return null;
  return new BlockRangeSelection(doc.resolve(start), doc.resolve(end));
}

/** Blockauswahl über Indizes der obersten Ebene (einschließlich). */
export function blockRangeByIndex(
  doc: PMNode,
  first: number,
  last: number,
): BlockRangeSelection | null {
  const lo = Math.max(0, Math.min(first, last));
  const hi = Math.min(doc.childCount - 1, Math.max(first, last));
  if (hi < lo) return null;
  let start = 0;
  for (let i = 0; i < lo; i++) start += doc.child(i).nodeSize;
  let end = start;
  for (let i = lo; i <= hi; i++) end += doc.child(i).nodeSize;
  return new BlockRangeSelection(doc.resolve(start), doc.resolve(end));
}

export const blockSelectionKey = new PluginKey('jotion-block-selection');

/** Hebt die Auswahl eines ganzen Blocks auf, wenn in dessen Inhalt geklickt wird. */
function clearNodeSelectionOnInnerClick(view: EditorView, e: Event): void {
  const sel = view.state.selection;
  if (!(sel instanceof NodeSelection) && !(sel instanceof BlockRangeSelection)) return;
  const target = e.target as Node | null;
  if (!target) return;
  let inside = false;
  if (sel instanceof NodeSelection) {
    const dom = view.nodeDOM(sel.from);
    inside = dom instanceof Node && dom !== target && dom.contains(target);
  } else {
    view.state.doc.nodesBetween(sel.from, sel.to, (_n, pos) => {
      const dom = view.nodeDOM(pos);
      if (dom instanceof Node && dom.contains(target)) inside = true;
      return false;
    });
  }
  if (!inside) return;
  const $end = view.state.doc.resolve(sel.to);
  const next = TextSelection.findFrom($end, 1, true) ?? TextSelection.findFrom($end, -1, true);
  if (next) view.dispatch(view.state.tr.setSelection(next).setMeta('addToHistory', false));
}

type Json = { attrs?: Record<string, unknown>; content?: Json[]; [k: string]: unknown };

/** Kopie ohne Block-IDs (die IDs vergibt der Editor für die Kopie neu). */
function stripIds(json: Json): Json {
  const { attrs, content, ...rest } = json;
  return {
    ...rest,
    ...(attrs ? { attrs: { ...attrs, id: null } } : {}),
    ...(content ? { content: content.map(stripIds) } : {}),
  };
}

const LIST_ITEMS = new Set(['listItem', 'taskItem']);

/**
 * Dupliziert den Block mit dem Cursor (in Listen den ganzen Listenpunkt) bzw. alle markierten
 * Blöcke und setzt die Kopie direkt darunter (Strg/⌘ + D wie in Notion).
 */
export function duplicateBlocks(state: EditorState) {
  const sel = state.selection;
  const schema = state.schema;
  if (sel instanceof BlockRangeSelection) {
    const json = (state.doc.slice(sel.from, sel.to).content.toJSON() ?? []) as Json[];
    const copy = Fragment.fromJSON(schema, json.map(stripIds));
    const tr = state.tr.insert(sel.to, copy);
    const next = blockRangeBetween(tr.doc, sel.to, sel.to + copy.size);
    if (next) tr.setSelection(next);
    return tr;
  }
  const $from = sel.$from;
  if ($from.depth < 1) return null;
  let depth = $from.depth;
  if (depth > 1 && LIST_ITEMS.has($from.node(depth - 1).type.name)) depth -= 1;
  const node = $from.node(depth);
  const end = $from.after(depth);
  const copy = schema.nodeFromJSON(stripIds(node.toJSON() as Json));
  const tr = state.tr.insert(end, copy);
  // Cursor an dieselbe Stelle in der Kopie
  const offset = sel.from - $from.before(depth);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(end + offset, tr.doc.content.size))));
  return tr;
}

/**
 * Verschiebt den Block am Cursor (oder die markierten Blöcke) um eine Stelle nach oben oder
 * unten, innerhalb desselben Elternblocks (Strg/⌘ + Shift + ↑/↓ wie in Notion). Listenpunkte
 * wandern als ganzer Punkt. Liefert null, wenn es dort nicht weitergeht.
 */
export function moveBlocks(state: EditorState, dir: -1 | 1) {
  const sel = state.selection;
  let start: number;
  let end: number;
  if (sel instanceof BlockRangeSelection) {
    start = sel.from;
    end = sel.to;
  } else {
    const $from = sel.$from;
    if ($from.depth < 1) return null;
    let depth = $from.depth;
    // Im Toggle-Titel oder in einer Tabellenzelle: den ganzen umgebenden Block verschieben
    while (depth > 1 && !$from.node(depth - 1).type.spec.content?.includes('block')) depth -= 1;
    if (depth > 1 && LIST_ITEMS.has($from.node(depth - 1).type.name)) depth -= 1;
    start = $from.before(depth);
    end = $from.after(depth);
  }
  const $start = state.doc.resolve(start);
  const $end = state.doc.resolve(end);
  const neighbor = dir < 0 ? $start.nodeBefore : $end.nodeAfter;
  if (!neighbor) return null;
  const moved = state.doc.slice(start, end).content;
  const tr = state.tr;
  let shift: number;
  if (dir < 0) {
    tr.replaceWith(start - neighbor.nodeSize, end, moved.append(Fragment.from(neighbor)));
    shift = -neighbor.nodeSize;
  } else {
    tr.replaceWith(start, end + neighbor.nodeSize, Fragment.from(neighbor).append(moved));
    shift = neighbor.nodeSize;
  }
  if (sel instanceof BlockRangeSelection) {
    const next = blockRangeBetween(tr.doc, start + shift, end + shift);
    if (next) tr.setSelection(next);
  } else {
    tr.setSelection(TextSelection.create(tr.doc, sel.anchor + shift, sel.head + shift));
  }
  return tr;
}

function move(editor: Editor, dir: -1 | 1): boolean {
  if (!editor.isEditable) return false;
  const tr = moveBlocks(editor.state, dir);
  // Am Rand trotzdem schlucken, sonst erweitert der Browser die Textauswahl
  if (tr) editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** Hebt ausgewählte Blöcke hervor; Escape hebt die Auswahl auf. */
export const BlockSelection = Extension.create({
  name: 'blockSelection',
  addKeyboardShortcuts() {
    return {
      'Mod-d': ({ editor }) => {
        if (!editor.isEditable) return false;
        const tr = duplicateBlocks(editor.state);
        if (!tr) return false;
        editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
      'Mod-Shift-ArrowUp': ({ editor }) => move(editor, -1),
      'Mod-Shift-ArrowDown': ({ editor }) => move(editor, 1),
      Escape: ({ editor }) => {
        const sel = editor.state.selection;
        if (!(sel instanceof BlockRangeSelection)) return false;
        editor.view.dispatch(
          editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(sel.from + 1))),
        );
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: blockSelectionKey,
        // Klicks in Blöcke mit eigener Bedienung (Datenbank, Diagramm, Einbettung) erreichen
        // ProseMirror nicht. Ohne das bliebe der Block nach dem Einfügen blau markiert.
        view: (view) => {
          const onDown = (e: Event) => clearNodeSelectionOnInnerClick(view, e);
          view.dom.addEventListener('mousedown', onDown, true);
          view.dom.addEventListener('touchstart', onDown, { capture: true, passive: true });
          return {
            destroy: () => {
              view.dom.removeEventListener('mousedown', onDown, true);
              view.dom.removeEventListener('touchstart', onDown, true);
            },
          };
        },
        props: {
          decorations: (state) => {
            const sel = state.selection;
            if (!(sel instanceof BlockRangeSelection)) return null;
            const decos: Decoration[] = [];
            state.doc.forEach((node, offset) => {
              if (offset >= sel.from && offset + node.nodeSize <= sel.to)
                decos.push(
                  Decoration.node(offset, offset + node.nodeSize, { class: 'jt-block-selected' }),
                );
            });
            return DecorationSet.create(state.doc, decos);
          },
          // Tippen ersetzt die ausgewählten Blöcke durch einen Absatz mit dem Zeichen
          handleTextInput: (view, _from, _to, text) => {
            const sel = view.state.selection;
            if (!(sel instanceof BlockRangeSelection)) return false;
            const para = view.state.schema.nodes.paragraph;
            if (!para) return false;
            const tr = view.state.tr.replaceWith(
              sel.from,
              sel.to,
              para.create(null, view.state.schema.text(text)),
            );
            tr.setSelection(TextSelection.create(tr.doc, sel.from + 1 + text.length));
            view.dispatch(tr);
            return true;
          },
        },
      }),
    ];
  },
});
