import type { Editor, Range } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { CONTENT_COLOR_NAMES } from '@jotion/editor';
import {
  BarChart3,
  MousePointerClick,
  CheckSquare,
  ChevronRight,
  CircleHelp,
  Code,
  Columns2,
  Columns3,
  Columns4,
  File as FileIcon,
  Database,
  FileText,
  Film,
  GalleryVerticalEnd,
  Gauge,
  Globe,
  Hourglass,
  ImageIcon,
  ListTree,
  Bookmark,
  Music,
  Mic,
  Navigation,
  PanelsTopLeft,
  Radical,
  RefreshCw,
  Sigma,
  Table,
  Heading1,
  Heading2,
  Heading3,
  Link2,
  List,
  ListOrdered,
  Palette,
  Lightbulb,
  Minus,
  Quote,
  Sheet,
  Sparkles,
  Table2,
  Type,
  type LucideIcon,
} from 'lucide-react';

export interface CommandContext {
  createSubpage: () => Promise<string | null>;
  pickPage: () => Promise<string | null>;
  /** Phase 4: Datenbank unter der aktuellen Seite anlegen (inline, ganzseitig oder verknüpft) */
  createDatabase?: (opts: { inline: boolean; sourceDatabaseId?: string }) => Promise<string | null>;
  /** Phase 7: Chart-Ansicht in einer Datenbank anlegen, liefert die ID der Ansicht */
  createChart?: (databaseId: string) => Promise<string | null>;
  /** Phase 10: Inhaltsseite eines Synced Blocks anlegen */
  createSyncedBlock?: () => Promise<string | null>;
  /** KI schreiben lassen; fehlt, solange kein Anbieter eingerichtet ist */
  writeWithAi?: () => void;
  /** Sprachnotiz einfügen und aufnehmen */
  recordVoice?: (editor: Editor, range: Range | null) => void;
  /** Namen der ersten Reiter in der Sprache der Oberfläche */
  tabTitles?: () => string[];
}

export interface BlockCommand {
  id: string;
  icon: LucideIcon;
  /** Suchbegriffe (deutsch und englisch) */
  aliases: string[];
  /** Kann ein bestehender Block in diesen Typ umgewandelt werden? */
  turnInto?: boolean;
  /** Markdown-Kürzel zur Anzeige */
  shortcut?: string;
  /** Farbbefehl: zeigt statt des Icons ein Farbmuster (Text- oder Hintergrundfarbe) */
  swatch?: { color: string; background: boolean };
  run: (editor: Editor, range: Range | null, ctx: CommandContext) => void | Promise<void>;
}

const chainAt = (editor: Editor, range: Range | null) =>
  range ? editor.chain().focus().deleteRange(range) : editor.chain().focus();

/**
 * Nach dem Einfügen dahinter weiterschreiben, statt den Block blau markiert stehen zu lassen (die
 * nächste Eingabe würde ihn ersetzen).
 */
export function continueAfterBlock(editor: Editor) {
  const { selection } = editor.state;
  if (!(selection instanceof NodeSelection)) return;
  const after = selection.$to.nodeAfter;
  if (after?.isTextblock) editor.commands.setTextSelection(selection.to + 1);
  else editor.commands.createParagraphNear();
}

function insertDatabaseBlock(editor: Editor, id: string) {
  editor.chain().focus().insertDatabase(id).run();
  continueAfterBlock(editor);
}

/** Alle Blocktypen für Slash-Menü und "Umwandeln in". */
export const BLOCK_COMMANDS: BlockCommand[] = [
  {
    id: 'text',
    icon: Type,
    aliases: ['text', 'absatz', 'paragraph'],
    turnInto: true,
    run: (e, r) => void chainAt(e, r).setParagraph().run(),
  },
  {
    id: 'h1',
    icon: Heading1,
    aliases: ['überschrift 1', 'heading 1', 'h1', 'titel'],
    turnInto: true,
    shortcut: '#',
    run: (e, r) => void chainAt(e, r).setHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    icon: Heading2,
    aliases: ['überschrift 2', 'heading 2', 'h2'],
    turnInto: true,
    shortcut: '##',
    run: (e, r) => void chainAt(e, r).setHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    icon: Heading3,
    aliases: ['überschrift 3', 'heading 3', 'h3'],
    turnInto: true,
    shortcut: '###',
    run: (e, r) => void chainAt(e, r).setHeading({ level: 3 }).run(),
  },
  {
    id: 'bullet',
    icon: List,
    aliases: ['aufzählung', 'liste', 'bullet', 'list', 'ul'],
    turnInto: true,
    shortcut: '-',
    run: (e, r) => void chainAt(e, r).toggleBulletList().run(),
  },
  {
    id: 'numbered',
    icon: ListOrdered,
    aliases: ['nummerierte liste', 'numbered', 'ordered', 'ol', '1.'],
    turnInto: true,
    shortcut: '1.',
    run: (e, r) => void chainAt(e, r).toggleOrderedList().run(),
  },
  {
    id: 'todo',
    icon: CheckSquare,
    aliases: ['to-do', 'todo', 'aufgabe', 'checkbox', 'task'],
    turnInto: true,
    shortcut: '[]',
    run: (e, r) => void chainAt(e, r).toggleTaskList().run(),
  },
  {
    id: 'toggle',
    icon: ChevronRight,
    aliases: ['toggle', 'aufklappen', 'details'],
    turnInto: true,
    shortcut: '>',
    run: (e, r) =>
      void chainAt(e, r).setDetails().updateAttributes('details', { open: true }).run(),
  },
  {
    id: 'flashcard',
    icon: GalleryVerticalEnd,
    aliases: ['karteikarte', 'lernkarte', 'flashcard', 'frage', 'lernen'],
    run: (e, r) =>
      void chainAt(e, r).setDetails().updateAttributes('details', { open: true }).run(),
  },
  ...([1, 2, 3] as const).map<BlockCommand>((n) => ({
    id: `toggleH${n}`,
    icon: n === 1 ? Heading1 : n === 2 ? Heading2 : Heading3,
    aliases: [
      `toggle überschrift ${n}`,
      `toggle heading ${n}`,
      `toggle h${n}`,
      'toggle überschrift',
      'toggle heading',
    ],
    turnInto: true,
    run: (e, r) => void chainAt(e, r).setToggleHeading(n).run(),
  })),
  {
    id: 'quote',
    icon: Quote,
    aliases: ['zitat', 'quote', 'blockquote'],
    turnInto: true,
    shortcut: '"',
    run: (e, r) => void chainAt(e, r).toggleBlockquote().run(),
  },
  {
    id: 'callout',
    icon: Lightbulb,
    aliases: ['callout', 'hinweis', 'kasten', 'info'],
    turnInto: true,
    run: (e, r) => void chainAt(e, r).setCallout().run(),
  },
  {
    id: 'code',
    icon: Code,
    aliases: ['code', 'codeblock', 'programm'],
    turnInto: true,
    shortcut: '```',
    run: (e, r) => void chainAt(e, r).toggleCodeBlock().run(),
  },
  {
    id: 'divider',
    icon: Minus,
    aliases: ['trennlinie', 'divider', 'linie', 'hr'],
    shortcut: '---',
    run: (e, r) => void chainAt(e, r).setHorizontalRule().run(),
  },
  {
    id: 'ai',
    icon: Sparkles,
    aliases: ['ki schreiben', 'ki', 'ai', 'assistent', 'write with ai', 'text erstellen'],
    run: (e, r, ctx) => {
      if (r) e.chain().focus().deleteRange(r).run();
      ctx.writeWithAi?.();
    },
  },
  // Phase 3: Medien, Einbettungen, Layout, Formeln
  {
    id: 'image',
    icon: ImageIcon,
    aliases: ['bild', 'image', 'foto', 'picture', 'img'],
    run: (e, r) => void chainAt(e, r).insertMedia('image').run(),
  },
  {
    id: 'video',
    icon: Film,
    aliases: ['video', 'film', 'clip'],
    run: (e, r) => void chainAt(e, r).insertMedia('video').run(),
  },
  {
    id: 'audio',
    icon: Music,
    aliases: ['audio', 'ton', 'musik', 'sound', 'mp3'],
    run: (e, r) => void chainAt(e, r).insertMedia('audio').run(),
  },
  {
    id: 'file',
    icon: FileIcon,
    aliases: ['datei', 'file', 'anhang', 'upload', 'attachment'],
    run: (e, r) => void chainAt(e, r).insertMedia('file').run(),
  },
  {
    id: 'pdf',
    icon: FileText,
    aliases: ['pdf', 'dokument'],
    run: (e, r) => void chainAt(e, r).insertMedia('pdf').run(),
  },
  {
    id: 'bookmark',
    icon: Bookmark,
    aliases: ['lesezeichen', 'bookmark', 'link-vorschau', 'web'],
    run: (e, r) => void chainAt(e, r).insertBookmark().run(),
  },
  {
    id: 'embed',
    icon: Globe,
    aliases: ['einbetten', 'embed', 'youtube', 'vimeo', 'figma', 'maps', 'karte', 'iframe'],
    run: (e, r) => void chainAt(e, r).insertEmbed().run(),
  },
  {
    id: 'table',
    icon: Table,
    aliases: ['tabelle', 'table', 'raster'],
    run: (e, r) => void chainAt(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  ...([2, 3, 4, 5] as const).map<BlockCommand>((n) => ({
    id: `columns${n}`,
    icon: n === 2 ? Columns2 : n === 3 ? Columns3 : Columns4,
    aliases: [`${n} spalten`, `${n} columns`, 'spalten', 'columns', 'layout'],
    run: (e, r) => void chainAt(e, r).insertColumns(n).run(),
  })),
  {
    id: 'toc',
    icon: ListTree,
    aliases: ['inhaltsverzeichnis', 'table of contents', 'toc', 'inhalt'],
    run: (e, r) => void chainAt(e, r).insertTableOfContents().run(),
  },
  {
    id: 'breadcrumb',
    icon: Navigation,
    aliases: ['breadcrumb', 'pfad', 'navigation'],
    run: (e, r) => void chainAt(e, r).insertBreadcrumb().run(),
  },
  {
    id: 'math',
    icon: Sigma,
    aliases: ['formel', 'gleichung', 'math', 'equation', 'katex', 'latex', 'tex'],
    run: (e, r) => void chainAt(e, r).insertMathBlock().run(),
  },
  {
    id: 'mathInline',
    icon: Radical,
    aliases: ['inline-formel', 'inline equation', 'inline math'],
    run: (e, r) => void chainAt(e, r).insertMathInline('x').run(),
  },
  {
    id: 'page',
    icon: FileText,
    aliases: ['seite', 'unterseite', 'page', 'subpage'],
    run: async (e, r, ctx) => {
      if (r) e.chain().focus().deleteRange(r).run();
      const id = await ctx.createSubpage();
      if (id) e.chain().focus().insertSubpage(id).run();
    },
  },
  {
    id: 'syncedBlock',
    icon: RefreshCw,
    aliases: ['synced block', 'synchron', 'sync', 'synchronisierter block'],
    run: async (e, r, ctx) => {
      if (r) e.chain().focus().deleteRange(r).run();
      const id = await ctx.createSyncedBlock?.();
      if (id) e.chain().focus().insertSyncedBlock(id).run();
    },
  },
  {
    id: 'pageLink',
    icon: Link2,
    aliases: ['link zu seite', 'seitenlink', 'link to page', 'verweis'],
    run: async (e, r, ctx) => {
      if (r) e.chain().focus().deleteRange(r).run();
      const id = await ctx.pickPage();
      if (id) e.chain().focus().insertPageLink(id).run();
    },
  },
  {
    id: 'database',
    icon: Table2,
    aliases: ['datenbank', 'tabelle', 'database', 'table', 'inline'],
    run: async (e, r, ctx) => {
      if (r) e.chain().focus().deleteRange(r).run();
      const id = await ctx.createDatabase?.({ inline: true });
      if (id) insertDatabaseBlock(e, id);
    },
  },
  {
    id: 'databaseFullPage',
    icon: Sheet,
    aliases: ['datenbank ganzseitig', 'full page database', 'datenbankseite'],
    run: async (e, r, ctx) => {
      if (r) e.chain().focus().deleteRange(r).run();
      const id = await ctx.createDatabase?.({ inline: false });
      if (id) e.chain().focus().insertSubpage(id).run();
    },
  },
  {
    id: 'databaseLinked',
    icon: Database,
    aliases: ['verknüpfte datenbank', 'linked database', 'linked view', 'ansicht einer datenbank'],
    run: async (e, r, ctx) => {
      if (r) e.chain().focus().deleteRange(r).run();
      const source = await ctx.pickPage();
      if (!source) return;
      const id = await ctx.createDatabase?.({ inline: true, sourceDatabaseId: source });
      if (id) insertDatabaseBlock(e, id);
    },
  },
  {
    id: 'button',
    icon: MousePointerClick,
    aliases: ['button', 'knopf', 'schaltfläche', 'automatisierung', 'aktion'],
    run: (e, r) => void chainAt(e, r).insertButton().run(),
  },
  {
    id: 'chart',
    icon: BarChart3,
    aliases: ['diagramm', 'chart', 'grafik', 'balken', 'kreisdiagramm', 'graph'],
    run: async (e, r, ctx) => {
      if (r) e.chain().focus().deleteRange(r).run();
      const db = await ctx.pickPage();
      if (!db) return;
      const viewId = await ctx.createChart?.(db);
      if (viewId) e.chain().focus().insertChart(db, viewId).run();
    },
  },
  {
    id: 'tabs',
    icon: PanelsTopLeft,
    aliases: ['reiter', 'tabs', 'registerkarten', 'karteireiter'],
    run: (e, r, ctx) =>
      void chainAt(e, r)
        .insertTabs(ctx.tabTitles?.() ?? ['1', '2'])
        .run(),
  },
  {
    id: 'countdown',
    icon: Hourglass,
    aliases: ['countdown', 'tage bis', 'frist', 'deadline', 'stichtag', 'noch tage'],
    run: (e, r) => {
      chainAt(e, r).insertCountdown().run();
      continueAfterBlock(e);
    },
  },
  {
    id: 'progress',
    icon: Gauge,
    aliases: ['fortschritt', 'fortschrittsbalken', 'progress', 'prozent', 'ring', 'ziel'],
    run: (e, r) => {
      chainAt(e, r).insertProgress().run();
      continueAfterBlock(e);
    },
  },
  {
    id: 'quiz',
    icon: CircleHelp,
    aliases: ['quiz', 'frage', 'multiple choice', 'question', 'test', 'abfrage'],
    run: (e, r) => void chainAt(e, r).insertQuiz().run(),
  },
  {
    id: 'voice',
    icon: Mic,
    aliases: ['sprachnotiz', 'aufnahme', 'mikrofon', 'diktat', 'voice note', 'record'],
    run: (e, r, ctx) => {
      ctx.recordVoice?.(e, r);
      continueAfterBlock(e);
    },
  },
  // Farben wie in Notion: "/rot", "/blau hintergrund" färben den Block
  ...CONTENT_COLOR_NAMES.map<BlockCommand>((c) => ({
    id: `color-${c}`,
    icon: Palette,
    aliases: [c, 'farbe', 'color', 'textfarbe', 'text color'],
    swatch: { color: c, background: false },
    run: (e, r) =>
      void chainAt(e, r)
        .setBlockColor(c === 'default' ? null : c)
        .run(),
  })),
  ...CONTENT_COLOR_NAMES.map<BlockCommand>((c) => ({
    id: `bg-${c}`,
    icon: Palette,
    aliases: [`${c} background`, 'hintergrund', 'background', 'farbe', 'color'],
    swatch: { color: c, background: true },
    run: (e, r) =>
      void chainAt(e, r)
        .setBlockColor(c === 'default' ? null : `${c}_background`)
        .run(),
  })),
];

/** Überschriften im Slash-Menü: Gruppe beginnt beim genannten Befehl */
const GROUP_STARTS: Record<string, CommandGroup> = {
  text: 'basic',
  image: 'media',
  table: 'layout',
  database: 'data',
  tabs: 'extras',
  'color-default': 'colors',
};
export type CommandGroup = 'recent' | 'basic' | 'media' | 'layout' | 'data' | 'extras' | 'colors';
export interface MenuCommand extends BlockCommand {
  group?: CommandGroup;
}

let group: CommandGroup = 'basic';
const GROUPED: MenuCommand[] = BLOCK_COMMANDS.map((c) => {
  group = GROUP_STARTS[c.id] ?? group;
  return { ...c, group };
});

const RECENT_KEY = 'jotion:recent-blocks';
const RECENT_MAX = 4;
function recentIds(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
/** Merkt sich den Befehl für „Zuletzt benutzt“ (nur in diesem Browser) */
export function rememberCommand(id: string): void {
  try {
    const next = [id, ...recentIds().filter((x) => x !== id)].slice(0, RECENT_MAX);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* ohne Speicher keine Liste */
  }
}

/** Alle Befehle nach Gruppen, die zuletzt benutzten oben */
function allCommands(): MenuCommand[] {
  const recent = recentIds().flatMap((id): MenuCommand[] => {
    const c = BLOCK_COMMANDS.find((x) => x.id === id);
    return c ? [{ ...c, group: 'recent' }] : [];
  });
  // Mit einem einzelnen Eintrag wäre die Liste nur im Weg
  return recent.length > 1 ? [...recent, ...GROUPED] : GROUPED;
}

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function filterCommands(query: string, label: (id: string) => string): MenuCommand[] {
  const q = normalize(query.trim());
  if (!q) return allCommands();
  // Wortweise: "blau hintergrund" findet "Blau (Hintergrund)"
  const words = q.split(/\s+/);
  return BLOCK_COMMANDS.filter((c) =>
    [label(c.id), ...c.aliases].some((a) => {
      const n = normalize(a);
      return n.includes(q) || words.every((w) => n.includes(w));
    }),
  );
}
