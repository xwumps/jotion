import { findTags, noTagMark, NOT_TEXT, type FoundTag } from '@jotion/editor';
import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey('tags');
/** Knoten sind unveränderlich: gelesen wird nur, was sich geändert hat */
const cache = new WeakMap<Node, FoundTag[]>();

/** Tags eines Textblocks, Positionen relativ zu seinem Inhalt */
function tagsOf(block: Node): FoundTag[] {
  let found = cache.get(block);
  if (!found) {
    let text = '';
    block.forEach((n) => {
      const plain = n.isText && !n.marks.some((m) => noTagMark(m.type.name));
      text += plain ? n.text! : NOT_TEXT.repeat(n.nodeSize);
    });
    found = findTags(text);
    cache.set(block, found);
  }
  return found;
}

/** Färbt #tags im Text ein; ein Klick darauf ruft open() auf (null: nur einfärben). */
export function createTags(open: () => ((tag: string) => void) | null) {
  return Extension.create({
    name: 'tags',
    addProseMirrorPlugins() {
      return [
        new Plugin<DecorationSet>({
          key,
          state: {
            init: (_, state) => build(state.doc, !!open()),
            apply: (tr, old) => (tr.docChanged ? build(tr.doc, !!open()) : old),
          },
          props: {
            decorations: (state) => key.getState(state) as DecorationSet,
            handleClick(_view, _pos, event) {
              const el = (event.target as HTMLElement).closest<HTMLElement>('.jt-tag[data-open]');
              const run = open();
              if (!el || !run || event.button !== 0 || event.shiftKey) return false;
              run(el.dataset.tag!);
              return true;
            },
          },
        }),
      ];
    },
  });
}

function build(doc: Node, clickable: boolean): DecorationSet {
  const out: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.spec.code) return false;
    for (const t of tagsOf(node))
      out.push(
        Decoration.inline(pos + 1 + t.from, pos + 1 + t.to, {
          class: 'jt-tag',
          'data-tag': t.label,
          ...(clickable ? { 'data-open': '' } : {}),
        }),
      );
    return false;
  });
  return DecorationSet.create(doc, out);
}
