import { mergeAttributes, Node } from '@tiptap/core';
import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model';
import {
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

/** So viele Reiter legt der Knopf "+" höchstens an (mehr bleiben erhalten, z. B. aus einem Import) */
export const MAX_TABS = 20;
export const MAX_TAB_TITLE = 80;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tabs: {
      /** Fügt einen Block mit Reitern ein, der Cursor steht im ersten. */
      insertTabs: (titles: string[]) => ReturnType;
    };
  }
}

interface TabsState {
  /** Aktiver Reiter je Block (Block-ID → ID des Reiters). Nur in diesem Browser, nie im Dokument. */
  active: ReadonlyMap<string, string>;
  decorations: DecorationSet;
}
export const tabsKey = new PluginKey<TabsState>('jotion-tabs');

const idOf = (n: PMNode) => (typeof n.attrs.id === 'string' ? n.attrs.id : '');

function activeIndexIn(node: PMNode, active: ReadonlyMap<string, string>): number {
  const wanted = active.get(idOf(node));
  if (!wanted) return 0;
  for (let i = 0; i < node.childCount; i++) if (idOf(node.child(i)) === wanted) return i;
  return 0;
}

/** Sichtbarer Reiter eines Reiter-Blocks (ohne eigene Wahl der erste) */
export const activeTabIndex = (state: EditorState, node: PMNode): number =>
  activeIndexIn(node, tabsKey.getState(state)?.active ?? new Map());

function decorate(doc: PMNode, active: ReadonlyMap<string, string>): DecorationSet {
  const out: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock) return false;
    if (node.type.name !== 'tabs') return true;
    const index = activeIndexIn(node, active);
    let at = pos + 1;
    for (let i = 0; i < index; i++) at += node.child(i).nodeSize;
    if (node.childCount)
      out.push(Decoration.node(at, at + node.child(index).nodeSize, { class: 'is-active' }));
    return true;
  });
  return out.length ? DecorationSet.create(doc, out) : DecorationSet.empty;
}

/** Alle Reiter um eine Stelle herum: [Block-ID, ID des Reiters] */
function tabsAround($pos: ResolvedPos, upTo = $pos.depth): [string, string][] {
  const out: [string, string][] = [];
  for (let d = 1; d < upTo; d++)
    if ($pos.node(d).type.name === 'tabs') out.push([idOf($pos.node(d)), idOf($pos.node(d + 1))]);
  return out;
}

/** Eigene Auswahländerungen, Eingaben und Rückgängig zeigen den Reiter mit dem Cursor. */
function revealsSelection(tr: Transaction): boolean {
  const sync = tr.getMeta('y-sync$') as { isUndoRedoOperation?: boolean } | undefined;
  if (sync) return Boolean(sync.isUndoRedoOperation);
  return tr.selectionSet || tr.docChanged;
}

const tabsPlugin = () =>
  new Plugin<TabsState>({
    key: tabsKey,
    state: {
      init: (_c, state) => ({ active: new Map(), decorations: decorate(state.doc, new Map()) }),
      apply: (tr, prev) => {
        const chosen =
          (tr.getMeta(tabsKey) as [string, string][] | undefined) ??
          (revealsSelection(tr)
            ? tabsAround(tr.selection.$from, tr.selection.$from.sharedDepth(tr.selection.to))
            : []);
        const changed = chosen.filter(([block, tab]) => block && prev.active.get(block) !== tab);
        if (!changed.length && !tr.docChanged) return prev;
        const active = changed.length ? new Map([...prev.active, ...changed]) : prev.active;
        return { active, decorations: decorate(tr.doc, active) };
      },
    },
    props: {
      decorations(state) {
        return tabsKey.getState(state)?.decorations;
      },
    },
  });

const newTab = (node: PMNode, title: string) => {
  const { tab, paragraph } = node.type.schema.nodes;
  return tab!.create({ id: crypto.randomUUID(), title }, paragraph!.create());
};
const tabPos = (node: PMNode, pos: number, index: number) => {
  let at = pos + 1;
  for (let i = 0; i < index; i++) at += node.child(i).nodeSize;
  return at;
};

/**
 * Zeigt den Reiter index des Blocks an pos. Steht der Cursor in einem anderen Reiter desselben
 * Blocks, wandert er mit, sonst landete Getipptes unsichtbar im alten.
 */
export function activateTab(state: EditorState, pos: number, index: number): Transaction | null {
  const node = state.doc.nodeAt(pos);
  if (node?.type.name !== 'tabs' || !node.maybeChild(index)) return null;
  const tr = state.tr.setMeta(tabsKey, [[idOf(node), idOf(node.child(index))]]);
  const { from, to } = state.selection;
  const at = tabPos(node, pos, index);
  const inBlock = from > pos && to < pos + node.nodeSize;
  if (inBlock && !(from > at && to < at + node.child(index).nodeSize))
    tr.setSelection(Selection.near(state.doc.resolve(at + 1), 1));
  return tr.setMeta('addToHistory', false);
}

/** Neuer Reiter am Ende, gleich aktiv und mit dem Cursor darin */
export function addTab(state: EditorState, pos: number, title: string): Transaction | null {
  const node = state.doc.nodeAt(pos);
  if (node?.type.name !== 'tabs' || node.childCount >= MAX_TABS) return null;
  const at = pos + node.nodeSize - 1;
  const tab = newTab(node, title);
  const tr = state.tr.insert(at, tab);
  return tr
    .setSelection(TextSelection.create(tr.doc, at + 2))
    .setMeta(tabsKey, [[idOf(node), idOf(tab)]]);
}

/** Reiter samt Inhalt löschen (der letzte bleibt), danach ist der Nachbar aktiv */
export function removeTab(state: EditorState, pos: number, index: number): Transaction | null {
  const node = state.doc.nodeAt(pos);
  if (node?.type.name !== 'tabs' || node.childCount < 2 || !node.maybeChild(index)) return null;
  const at = tabPos(node, pos, index);
  const next = node.child(index + 1 < node.childCount ? index + 1 : index - 1);
  return state.tr
    .delete(at, at + node.child(index).nodeSize)
    .setMeta(tabsKey, [[idOf(node), idOf(next)]]);
}

export function moveTab(
  state: EditorState,
  pos: number,
  from: number,
  to: number,
): Transaction | null {
  const node = state.doc.nodeAt(pos);
  if (node?.type.name !== 'tabs' || from === to) return null;
  const tab = node.maybeChild(from);
  if (!tab || !node.maybeChild(to)) return null;
  const at = tabPos(node, pos, from);
  const tr = state.tr.delete(at, at + tab.nodeSize);
  const target = tabPos(tr.doc.nodeAt(pos)!, pos, to);
  tr.insert(target, tab);
  const { from: a, to: b } = state.selection;
  // Der Cursor bleibt an seiner Stelle im verschobenen Reiter
  if (state.selection instanceof TextSelection && a > at && b < at + tab.nodeSize)
    tr.setSelection(TextSelection.create(tr.doc, a - at + target, b - at + target));
  return tr.setMeta(tabsKey, [[idOf(node), idOf(tab)]]);
}

export function renameTab(
  state: EditorState,
  pos: number,
  index: number,
  title: string,
): Transaction | null {
  const node = state.doc.nodeAt(pos);
  const tab = node?.type.name === 'tabs' ? node.maybeChild(index) : null;
  if (!node || !tab || tab.attrs.title === title) return null;
  return state.tr.setNodeAttribute(tabPos(node, pos, index), 'title', title);
}

/** Macht alle Reiter sichtbar, in denen ein Element liegt (Sprung zu einem Block oder Treffer). */
export function revealInTabs(view: EditorView, el: Element): void {
  if (!el.closest('[data-type="tab"]')) return;
  const $pos = view.state.doc.resolve(view.posAtDOM(el, 0));
  const chosen = tabsAround($pos);
  // Das Element kann selbst ein Reiter sein, dann steht die Stelle direkt darin
  if ($pos.depth > 0 && $pos.parent.type.name === 'tab')
    chosen.push([idOf($pos.node(-1)), idOf($pos.parent)]);
  view.dispatch(view.state.tr.setMeta(tabsKey, chosen).setMeta('addToHistory', false));
}

/** Ein Reiter. Der Titel ist ein Attribut, der Inhalt sind normale Blöcke. */
export const Tab = Node.create({
  name: 'tab',
  content: 'block+',
  isolating: true,
  defining: true,
  selectable: false,
  addAttributes() {
    return {
      title: {
        default: '',
        parseHTML: (el) => (el.getAttribute('data-title') ?? '').slice(0, MAX_TAB_TITLE),
        renderHTML: (a) => ({ 'data-title': a.title }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="tab"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tab', class: 'jt-tab' }), 0];
  },
});

/** Block mit mehreren Reitern. Welcher offen ist, entscheidet jeder Browser für sich. */
export const Tabs = Node.create({
  name: 'tabs',
  group: 'block',
  content: 'tab+',
  isolating: true,
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-type="tabs"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tabs' }), 0];
  },
  addCommands() {
    return {
      insertTabs:
        (titles) =>
        ({ chain }) =>
          chain()
            .insertContent({
              type: 'tabs',
              content: titles.map((title) => ({
                type: 'tab',
                attrs: { title },
                content: [{ type: 'paragraph' }],
              })),
            })
            // Nach dem Einfügen steht der Cursor im letzten Reiter
            .command(({ tr }) => {
              const { $from } = tr.selection;
              for (let d = $from.depth; d > 0; d--)
                if ($from.node(d).type.name === 'tabs') {
                  tr.setSelection(Selection.near(tr.doc.resolve($from.start(d) + 1), 1));
                  break;
                }
              return true;
            })
            .run(),
    };
  },
  addProseMirrorPlugins() {
    return [tabsPlugin()];
  },
});
