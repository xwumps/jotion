import type { AnyExtension } from '@tiptap/core';
import { Extension, InputRule, wrappingInputRule } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import Blockquote from '@tiptap/extension-blockquote';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import UniqueID from '@tiptap/extension-unique-id';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { common, createLowlight } from 'lowlight';
import { BLOCK_NODE_TYPES } from './constants';
import { BackgroundColor, BlockColor, TextColor } from './marks/colors';
import { Callout } from './nodes/callout';
import { PageLink, Subpage } from './nodes/page-ref';
import { SyncedBlock } from './nodes/synced';
import { BlockSelection } from './block-selection';
import { MathBlock, MathInline, Mention } from './nodes/inline';
import { Breadcrumb, Column, ColumnList, TableOfContents } from './nodes/layout';
import { Audio, Bookmark, Embed, FileBlock, Image, Pdf, Video } from './nodes/media';
import { Chart } from './nodes/chart';
import { ButtonBlock } from './nodes/button';
import { Database } from './nodes/database';
import { Tab, Tabs } from './nodes/tabs';
import { Countdown, Progress } from './nodes/widgets';
import { Quiz, QuizAnswer, QuizExplanation, QuizQuestion } from './nodes/quiz';

export const lowlight = createLowlight(common);

/** Zitat wie bei Notion über `"` + Leerzeichen (">" ist für Toggles reserviert). */
const Quote = Blockquote.extend({
  addInputRules() {
    return [wrappingInputRule({ find: /^\s*["“„]\s$/, type: this.type })];
  },
});

/** Toggle über ">" + Leerzeichen. */
const Toggle = Details.extend({
  addInputRules() {
    return [
      new InputRule({
        find: /^>\s$/,
        handler: ({ state, range, chain }) => {
          // "> " in einer Überschrift macht daraus eine Toggle-Überschrift (wie bei Notion)
          const parent = state.doc.resolve(range.from).parent;
          if (parent.type.name === 'heading') {
            chain()
              .deleteRange(range)
              .setToggleHeading(Number(parent.attrs.level) || 1)
              .run();
            return;
          }
          // Wie bei Notion: neuer Toggle startet aufgeklappt, Enter im Titel führt in den Inhalt
          chain().deleteRange(range).setDetails().updateAttributes('details', { open: true }).run();
        },
      }),
    ];
  },
  // Das Plugin "detailsSelection" schiebt den Cursor aus scheinbar verstecktem Inhalt. Beim
  // Neuaufbau der Ansicht ist der Inhalt eines offenen Toggles kurz versteckt (setTimeout), dann
  // sprang der Cursor beim Tippen und Buchstaben landeten vertauscht oder hinter dem Toggle.
  addProseMirrorPlugins() {
    return [];
  },
  // Tiptap öffnet einen offenen Toggle per setTimeout mit "umschalten" statt "öffnen". Kam vorher
  // ein Update (schnelles Tippen gleich nach "> ", Sync), war er schon offen und klappte wieder zu;
  // Getipptes landete unsichtbar im Inhalt. Danach den Zustand aus dem Dokument erneut setzen.
  addNodeView() {
    const parent = this.parent?.();
    if (!parent) return null;
    return (props) => {
      const view = parent(props);
      const update = view.update?.bind(view) as ((node: PmNode) => boolean) | undefined;
      if (!update) return view;
      let latest = props.node;
      view.update = (node, ...rest) => {
        const ok = (update as (...a: unknown[]) => boolean)(node, ...rest);
        if (ok) latest = node;
        return ok;
      };
      if (props.node.attrs.open) setTimeout(() => update(latest));
      return view;
    };
  },
  addCommands() {
    return {
      ...this.parent?.(),
      setToggleHeading:
        (level) =>
        ({ state, tr, dispatch }) => {
          const { schema, selection } = state;
          const { $from } = selection;
          const lvl = Math.min(3, Math.max(0, Math.round(level)));
          const summaryType = schema.nodes.detailsSummary!;
          // Schon ein Toggle: nur die Stufe des Titels ändern
          if ($from.parent.type === summaryType) {
            if (dispatch) tr.setNodeMarkup($from.before(), undefined, { level: lvl });
            return true;
          }
          const block = $from.parent;
          if (!block.isTextblock || block.type.spec.code) return false;
          // Der Titel nimmt nur Text auf; Inline-Knoten wie Erwähnungen werden zu ihrem Text
          const texts: PmNode[] = [];
          block.forEach((child) => {
            if (child.isText) texts.push(child);
            else if (child.textContent) texts.push(schema.text(child.textContent, child.marks));
          });
          const details = schema.nodes.details!.create({ open: true }, [
            summaryType.create({ level: lvl }, texts),
            schema.nodes.detailsContent!.create(null, schema.nodes.paragraph!.create()),
          ]);
          const from = $from.before();
          const to = $from.after();
          if (!$from.node(-1).canReplaceWith($from.index(-1), $from.index(-1) + 1, details.type))
            return false;
          if (dispatch) {
            tr.replaceWith(from, to, details);
            const end = from + 2 + details.firstChild!.content.size;
            tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView();
          }
          return true;
        },
    };
  },
}).configure({ persist: true, HTMLAttributes: { class: 'jt-toggle' } });

/** Toggle-Titel. level 1 bis 3 macht daraus eine Toggle-Überschrift wie bei Notion. */
const ToggleSummary = DetailsSummary.extend({
  // Vor dem Backspace des Toggles, der sonst jeden Toggle zum Absatz macht
  priority: 101,
  addAttributes() {
    return {
      level: {
        default: 0,
        parseHTML: (el) => {
          const n = Number(el.getAttribute('data-level'));
          return n >= 1 && n <= 3 ? n : 0;
        },
        renderHTML: ({ level }) => (level ? { 'data-level': String(level) } : {}),
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      // Backspace am Anfang einer Toggle-Überschrift macht wieder eine normale Überschrift daraus,
      // der Inhalt rückt darunter (das Original macht aus jedem Toggle einen Absatz)
      Backspace: ({ editor }) => {
        const { state } = editor;
        const { selection, schema } = state;
        const { $from, empty } = selection;
        if (!empty || $from.parent.type !== this.type || $from.parentOffset !== 0) return false;
        const level = Number($from.parent.attrs.level) || 0;
        if (!level) return false;
        const details = $from.node(-1);
        if (details.type.name !== 'details') return false;
        const pos = $from.before(-1);
        const heading = schema.nodes.heading!.create({ level }, $from.parent.content);
        const body: PmNode[] = [];
        details.forEach((child) => {
          if (child.type.name !== 'detailsContent') return;
          child.forEach((b) => {
            if (!(b.type.name === 'paragraph' && b.content.size === 0)) body.push(b);
          });
        });
        return editor
          .chain()
          .command(({ tr }) => {
            tr.replaceWith(pos, pos + details.nodeSize, [heading, ...body]);
            tr.setSelection(TextSelection.create(tr.doc, pos + 1));
            return true;
          })
          .run();
      },
    };
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    toggleHeading: {
      /** Macht den Block (oder den Titel des Toggles) zur Toggle-Überschrift der Stufe 1 bis 3. */
      setToggleHeading: (level: number) => ReturnType;
    };
  }
}

/**
 * Toggle-Inhalt: Sichtbarkeit wird aus dem Dokumentzustand (open) gesetzt statt umgeschaltet.
 * Das Original schaltet "hidden" bei jedem Ereignis um und startet immer versteckt.
 */
const ToggleContent = DetailsContent.extend({
  addNodeView() {
    return ({ HTMLAttributes, getPos, editor }) => {
      const dom = document.createElement('div');
      for (const [key, value] of Object.entries({
        ...HTMLAttributes,
        'data-type': 'detailsContent',
      }))
        dom.setAttribute(key, String(value));
      const parentOpen = () => {
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (pos === undefined) return false;
        const parent = editor.state.doc.resolve(pos).parent;
        return parent.type.name === 'details' && Boolean(parent.attrs.open);
      };
      const sync = () => {
        // Nach dem Umschalten trägt das Toggle-Element die Klasse "is-open"
        const details = dom.parentElement?.parentElement;
        const open = details ? details.classList.contains('is-open') || parentOpen() : parentOpen();
        dom.hidden = !open;
      };
      dom.hidden = !parentOpen();
      // Beim Einfügen eines ganzen Toggles (z. B. Toggle-Überschrift) entsteht die Ansicht, bevor
      // der neue Zustand im Editor steht; parentOpen() sieht dann noch das alte Dokument
      setTimeout(sync, 0);
      dom.addEventListener('toggleDetailsContent', () => {
        const details = dom.parentElement?.parentElement;
        dom.hidden = details ? !details.classList.contains('is-open') : !parentOpen();
      });
      return {
        dom,
        contentDOM: dom,
        ignoreMutation: (mutation) =>
          mutation.type === 'selection'
            ? false
            : !dom.contains(mutation.target) || dom === mutation.target,
        update: (updatedNode) => {
          if (updatedNode.type.name !== 'detailsContent') return false;
          sync();
          return true;
        },
      };
    };
  },
});

/**
 * Blocktyp-Kürzel wie in Notion: Strg/⌘+Alt+4 To-do, 5 Aufzählung, 6 Nummeriert, 7 Toggle,
 * 8 Code. 0 (Text) und 1 bis 3 (Überschriften) bringt Tiptap schon mit. Dazu Strg/⌘+Enter.
 */
const NotionBlockShortcuts = Extension.create({
  name: 'notionBlockShortcuts',
  addKeyboardShortcuts() {
    return {
      'Mod-Alt-4': () => this.editor.commands.toggleTaskList(),
      'Mod-Alt-5': () => this.editor.commands.toggleBulletList(),
      'Mod-Alt-6': () => this.editor.commands.toggleOrderedList(),
      'Mod-Alt-7': () => {
        const { $from } = this.editor.state.selection;
        for (let d = $from.depth; d > 0; d--)
          if ($from.node(d).type.name === 'details') return true;
        return this.editor.chain().setDetails().updateAttributes('details', { open: true }).run();
      },
      'Mod-Alt-8': () => this.editor.commands.toggleCodeBlock(),
      // Strg/⌘+Enter: To-do abhaken bzw. Toggle auf- und zuklappen (der innerste Block zählt)
      'Mod-Enter': () => {
        const { state } = this.editor;
        const { $from } = state.selection;
        for (let d = $from.depth; d > 0; d--) {
          const node = $from.node(d);
          const name = node.type.name;
          if (name !== 'taskItem' && name !== 'details') continue;
          const attr = name === 'taskItem' ? 'checked' : 'open';
          const pos = $from.before(d);
          this.editor.view.dispatch(
            state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, [attr]: !node.attrs[attr] }),
          );
          return true;
        }
        return false;
      },
    };
  },
});

/**
 * Enter am Ende eines Toggle-Titels: in den Inhalt springen, entschieden nach dem Dokumentzustand.
 * Die Tiptap-Erweiterung prüft stattdessen, ob der Inhalt im DOM schon sichtbar ist; der wird
 * aber erst per setTimeout aufgeklappt. Auf langsamen Rechnern landete Text sonst hinter dem Toggle.
 */
const ToggleEnter = Extension.create({
  name: 'toggleEnter',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { state } = editor;
        const { $head, empty } = state.selection;
        if (!empty || $head.parent.type.name !== 'detailsSummary') return false;
        if ($head.parentOffset !== $head.parent.content.size) return false;
        const details = $head.node(-1);
        if (details.type.name !== 'details' || !details.attrs.open) return false;
        const contentPos = $head.after();
        const content = state.doc.nodeAt(contentPos);
        if (!content || content.type.name !== 'detailsContent') return false;
        const tr = state.tr;
        const start = contentPos + 1;
        const first = content.firstChild;
        // Vorhandenen leeren Absatz nutzen, sonst einen neuen am Anfang einfügen
        if (!(first && first.isTextblock && first.content.size === 0))
          tr.insert(start, state.schema.nodes.paragraph!.create());
        tr.setSelection(TextSelection.create(tr.doc, start + 1)).scrollIntoView();
        editor.view.dispatch(tr);
        return true;
      },
    };
  },
});

export interface ExtensionOptions {
  /** Platzhaltertext je Knoten (leer = kein Platzhalter) */
  placeholder?: (nodeType: string, level?: number) => string;
  /** Ersetzt einzelne Erweiterungen, z. B. mit React-NodeViews (Name muss gleich bleiben) */
  overrides?: AnyExtension[];
  /** Zusätzliche Erweiterungen (z. B. Collaboration, Slash-Menü) */
  extra?: AnyExtension[];
  /** Mit Collaboration übernimmt Yjs Undo/Redo */
  collaborative?: boolean;
  /**
   * 1.3.9: To-do im schreibgeschützten Editor abhaken (Stufe "interagieren"). Bekommt die
   * Block-ID; true lässt den Haken stehen, bis die Änderung vom Server zurückkommt.
   */
  onReadOnlyTaskToggle?: (blockId: string, checked: boolean) => boolean;
  /** 1.3.9: Nutzer dieses Editors; beim Abhaken wird er als checkedBy am To-do vermerkt */
  userId?: string;
}

/**
 * 1.3.9: To-do mit Attribut checkedBy (wer abgehakt hat). Lokales Abhaken trägt den Nutzer ein,
 * Zurücknehmen löscht ihn. Änderungen anderer (Yjs) bleiben unberührt.
 */
const JotionTaskItem = TaskItem.extend<(typeof TaskItem)['options'] & { userId: string | null }>({
  addOptions() {
    return { ...this.parent!(), userId: null };
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      checkedBy: {
        default: null,
        keepOnSplit: false,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-checked-by'),
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs.checkedBy ? { 'data-checked-by': String(attrs.checkedBy) } : {},
      },
    };
  },
  addProseMirrorPlugins() {
    const userId = this.options.userId;
    const type = this.name;
    if (!userId) return this.parent?.() ?? [];
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        key: new PluginKey('taskCheckedBy'),
        appendTransaction: (trs, oldState, newState) => {
          if (!trs.some((tr) => tr.docChanged && !tr.getMeta('y-sync$'))) return null;
          const before = new Map<string, boolean>();
          oldState.doc.descendants((n) => {
            if (n.type.name === type && typeof n.attrs.id === 'string')
              before.set(n.attrs.id, Boolean(n.attrs.checked));
          });
          const tr = newState.tr;
          newState.doc.descendants((n, pos) => {
            if (n.type.name !== type || typeof n.attrs.id !== 'string') return;
            const was = before.get(n.attrs.id);
            if (was === undefined || was === Boolean(n.attrs.checked)) return;
            const checkedBy = n.attrs.checked ? userId : null;
            if (n.attrs.checkedBy !== checkedBy)
              tr.setNodeMarkup(pos, undefined, { ...n.attrs, checkedBy });
          });
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});

/** Alle Inhalts-Erweiterungen von Jotion. Gleiches Schema in Browser und Tests. */
export function jotionExtensions(options: ExtensionOptions = {}): AnyExtension[] {
  const base: AnyExtension[] = [
    StarterKit.configure({
      blockquote: false,
      codeBlock: false,
      undoRedo: options.collaborative ? false : undefined,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
      heading: { levels: [1, 2, 3] },
      dropcursor: { color: 'var(--accent)', width: 3 },
    }),
    Quote,
    CodeBlockLowlight.configure({
      lowlight,
      defaultLanguage: 'plaintext',
      // Tab rückt im Codeblock ein wie in Notion (sonst springt der Fokus aus dem Editor)
      enableTabIndentation: true,
      tabSize: 2,
    }),
    TaskList,
    JotionTaskItem.configure({
      nested: true,
      userId: options.userId ?? null,
      ...(options.onReadOnlyTaskToggle
        ? {
            onReadOnlyChecked: (node, checked) =>
              typeof node.attrs.id === 'string' &&
              options.onReadOnlyTaskToggle!(node.attrs.id, checked),
          }
        : {}),
    }),
    Toggle,
    ToggleEnter,
    NotionBlockShortcuts,
    ToggleSummary,
    ToggleContent,
    Callout,
    Subpage,
    PageLink,
    SyncedBlock,
    TextColor,
    BackgroundColor,
    BlockColor,
    Image,
    Video,
    Audio,
    FileBlock,
    Pdf,
    Bookmark,
    Embed,
    Table.configure({ resizable: true, HTMLAttributes: { class: 'jt-table' } }),
    TableRow,
    TableHeader,
    TableCell,
    ColumnList,
    Column,
    TableOfContents,
    Breadcrumb,
    MathBlock,
    MathInline,
    Mention,
    BlockSelection,
    UniqueID.configure({
      types: [...BLOCK_NODE_TYPES],
      attributeName: 'id',
      // Fremde (Yjs-)Transaktionen nicht anfassen, sonst entstehen Endlosschleifen
      filterTransaction: (tr) => !tr.getMeta('y-sync$'),
    }),
    Database,
    Chart,
    ButtonBlock,
    Tabs,
    Tab,
    Countdown,
    Progress,
    Quiz,
    QuizQuestion,
    QuizAnswer,
    QuizExplanation,
  ];
  if (options.placeholder) {
    const ph = options.placeholder;
    base.push(
      Placeholder.configure({
        includeChildren: true,
        placeholder: ({ node }) => ph(node.type.name, node.attrs.level as number | undefined),
      }),
    );
  }
  const overrides = new Map((options.overrides ?? []).map((e) => [e.name, e]));
  return [...base.map((e) => overrides.get(e.name) ?? e), ...(options.extra ?? [])];
}
