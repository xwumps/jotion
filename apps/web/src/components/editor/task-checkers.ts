import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

/**
 * 1.3.9: Zeigt an abgehakten To-dos klein, wer abgehakt hat. Nur auf Seiten, auf denen außer
 * mir noch jemand abhaken darf, und nie für eigene Haken. Die Daten liefert get() bei jedem
 * Neuzeichnen; nach Änderungen an Namen oder Freigabe refreshTaskCheckers(view) aufrufen.
 */
export interface TaskCheckerState {
  enabled: boolean;
  me: string;
  names: Map<string, { name: string; guest: boolean }>;
}

const key = new PluginKey('taskCheckers');

export const refreshTaskCheckers = (view: EditorView) =>
  view.dispatch(view.state.tr.setMeta(key, true));

export function createTaskCheckers(get: () => TaskCheckerState) {
  return Extension.create({
    name: 'taskCheckers',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key,
          props: {
            decorations(state) {
              const s = get();
              if (!s.enabled) return null;
              const decos: Decoration[] = [];
              state.doc.descendants((node, pos) => {
                if (node.type.name !== 'taskItem') return;
                const by = node.attrs.checkedBy as string | null;
                if (!node.attrs.checked || !by || by === s.me) return;
                const person = s.names.get(by);
                if (!person) return;
                const short = person.name.trim().split(/\s+/)[0]!.slice(0, 14);
                decos.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    'data-checker': person.guest ? `${short} · G` : short,
                    title: person.name,
                  }),
                );
              });
              return decos.length ? DecorationSet.create(state.doc, decos) : null;
            },
          },
        }),
      ];
    },
  });
}
