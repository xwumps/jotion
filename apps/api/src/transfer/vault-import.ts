import { randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import {
  type FrontmatterValue,
  markdownToPm,
  parseWikiLink,
  splitFrontmatter,
} from '@jotion/editor/markdown';
import type { PmNode } from '@jotion/editor/projection';
import type { UploadedFileDto } from '@jotion/shared';
import { strFromU8 } from 'fflate';

/** Einstellungen, Papierkorb und Versionsverwaltung eines Vaults */
export const isVaultJunk = (path: string) =>
  /(^|\/)\.(obsidian|trash|git|smart-env|stfolder)\//.test(path);

const NOTION_NAME = /\s[0-9a-f]{32}(_all)?\.(md|csv)$/i;
const EMOJI =
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D]*$/u;
/** Frontmatter, das in Jotion eigene Felder hat */
const TITLE = 'title';
const CREATED = new Set(['created', 'erstellt', 'date created']);
const UPDATED = new Set(['updated', 'modified', 'geändert', 'date modified']);

export interface VaultNote {
  path: string;
  title: string | null;
  icon: string | null;
  created: Date | null;
  updated: Date | null;
  tags: string[];
  /** Übrige Eigenschaften, Listen mit Komma verbunden */
  props: Map<string, string>;
  /** Verschachteltes YAML im Original */
  rawYaml: string | null;
  body: string;
  /** Anhänge, auf die der Text verweist */
  files: Set<string>;
  /** Eingebettete Seiten und Datenbanken (Pfad ohne Endung) */
  embeds: Set<string>;
  /** Block-IDs der Überschriften in ihrer Reihenfolge */
  headings: string[];
  /** Überschrift (vereinfacht) oder "^kennung" → Block-ID */
  anchors: Map<string, string>;
}

/** Dateien eines Obsidian-Vaults: findet Ziele wie Obsidian und liest jede Notiz einmal. */
export class Vault {
  readonly uploads = new Map<string, (UploadedFileDto & { name: string }) | null>();
  private readonly notes = new Map<string, VaultNote>();
  private readonly byPath = new Map<string, string>();
  /** Dateiname → Pfade, kürzester zuerst */
  private readonly byName = new Map<string, string[]>();

  private constructor(
    private readonly files: Map<string, Uint8Array>,
    /** Echter Vault-Ordner; sonst nur Markdown mit Obsidian-Schreibweisen */
    private readonly settings: boolean,
  ) {
    const paths = [...files.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b));
    for (const path of paths) {
      this.byPath.set(path.toLowerCase(), path);
      const name = posix.basename(path).toLowerCase();
      this.byName.set(name, [...(this.byName.get(name) ?? []), path]);
    }
  }

  static detect(files: Map<string, Uint8Array>): Vault | null {
    const settings = files.delete('.obsidian');
    const paths = [...files.keys()];
    if (paths.some((p) => NOTION_NAME.test(p))) return null;
    const typical = () =>
      paths.some((p) => {
        if (!/\.md$/i.test(p)) return false;
        const md = strFromU8(files.get(p)!);
        return (
          /(?<!\\)\[\[[^[\]\n]+\]\]/.test(md) ||
          /^>\s*\[!\w/m.test(md) ||
          !!splitFrontmatter(md)?.entries?.length
        );
      });
    return settings || typical() ? new Vault(files, settings) : null;
  }

  /** Ziel eines Wikilinks: genauer Pfad, Pfad-Ende oder Dateiname (kürzester Pfad zuerst) */
  resolve(target: string, from: string): string | null {
    const t = target.normalize('NFC').replace(/^\//, '').toLowerCase();
    // Eine Datenbank liegt als CSV und als Notiz mit Tabelle vor: beide Pfade zeigen auf sie
    const names = /\.[a-z0-9]{1,8}$/.test(t) ? [t, `${t}.md`] : [`${t}.md`, `${t}.csv`];
    for (const name of names) {
      const near = posix.normalize(posix.join(posix.dirname(from).toLowerCase(), name));
      const exact = this.byPath.get(name) ?? this.byPath.get(near);
      if (exact) return exact;
      const found = this.byName
        .get(posix.basename(name))
        ?.find((p) => !name.includes('/') || p.toLowerCase().endsWith(`/${name}`));
      if (found) return found;
    }
    return null;
  }

  /** Ziel eines gewöhnlichen Links oder Bilds ("Ordner/Seite.md#Kopf", URL-kodiert) */
  resolveHref(href: string, from: string): string | null {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#')) return null;
    try {
      const target = decodeURIComponent(href.replace(/[#?].*$/, ''));
      return target ? this.resolve(target, from) : null;
    } catch {
      return null;
    }
  }

  note(path: string): VaultNote {
    let note = this.notes.get(path);
    if (!note) this.notes.set(path, (note = this.read(path)));
    return note;
  }

  /** Block zu "#Überschrift", "#Kapitel#Abschnitt" oder "#^kennung" */
  anchor(path: string, anchor: string): string | null {
    if (!/\.md$/i.test(path) || !this.files.has(path)) return null;
    const last = anchor.split('#').at(-1)!.trim();
    return this.note(path).anchors.get(last.startsWith('^') ? last : headingKey(last)) ?? null;
  }

  /** Vergebene IDs an Überschriften und Blöcke mit Kennung schreiben */
  assignAnchors(note: VaultNote, content: PmNode[]): PmNode[] {
    let i = 0;
    const walk = (nodes: PmNode[]): PmNode[] =>
      nodes.map((n) => {
        const { blockRef, ...attrs } = (n.attrs ?? {}) as Record<string, unknown>;
        const id =
          n.type === 'heading'
            ? note.headings[i++]
            : typeof blockRef === 'string'
              ? note.anchors.get(`^${blockRef}`)
              : undefined;
        return {
          ...n,
          ...(n.attrs || id ? { attrs: { ...attrs, ...(id ? { id } : {}) } } : {}),
          ...(n.content ? { content: walk(n.content) } : {}),
        };
      });
    return walk(content);
  }

  /** Hinweise auf Dateien, die nicht übernommen wurden */
  leftovers(): string[] {
    const rest = [...this.files.keys()].filter(
      (p) => !/\.(md|csv)$/i.test(p) && !this.uploads.has(p),
    );
    const canvas = rest.filter((p) => /\.(canvas|base)$/i.test(p));
    const other = rest.length - canvas.length;
    return [
      ...(canvas.length ? [`${canvas.length} Canvas- oder Base-Dateien übersprungen`] : []),
      ...(other ? [`${other} Dateien ohne Verweis im Text übersprungen`] : []),
    ];
  }

  private read(path: string): VaultNote {
    const md = strFromU8(this.files.get(path)!).replace(/\r\n?/g, '\n');
    const front = splitFrontmatter(md);
    const note: VaultNote = {
      path,
      title: null,
      icon: null,
      created: null,
      updated: null,
      tags: [],
      props: new Map(),
      rawYaml: front && !front.entries ? front.raw : null,
      body: front?.body ?? md,
      files: new Set(),
      embeds: new Set(),
      headings: [],
      anchors: new Map(),
    };
    for (const [key, value] of front?.entries ?? []) this.readEntry(note, key, value);

    const name = posix.basename(path).replace(/\.md$/i, '');
    const h1 = /^\s*# +([^\n]+?)\s*#*\s*(?:\n|$)/.exec(note.body);
    if (h1) {
      const heading = h1[1]!.trim();
      // Außerhalb eines echten Vaults ist die erste Überschrift wie bisher der Titel
      if (!note.title && !this.settings) note.title = heading;
      // Titel nicht doppelt zeigen
      if (heading === (note.title ?? name)) note.body = note.body.slice(h1[0].length);
    }

    const file = (target: string | null) => {
      if (target && !/\.(md|csv)$/i.test(target)) note.files.add(target);
    };
    const href = (to: string) => {
      file(this.resolveHref(to, path));
      return null;
    };
    const { content } = markdownToPm(note.body, {
      obsidian: {
        wiki: (link) => {
          const target = link.target ? this.resolve(link.target, path) : null;
          file(target);
          if (target && link.embed) note.embeds.add(target.replace(/\.(md|csv)$/i, ''));
          return null;
        },
      },
      resolveImage: href,
      resolveLink: href,
    });
    const walk = (nodes: PmNode[]) => {
      for (const n of nodes) {
        const ref = n.attrs?.blockRef;
        const id = n.type === 'heading' || typeof ref === 'string' ? randomUUID() : null;
        if (id && n.type === 'heading') {
          note.headings.push(id);
          const key = headingKey(plain(n));
          if (!note.anchors.has(key)) note.anchors.set(key, id);
        }
        if (id && typeof ref === 'string') note.anchors.set(`^${ref}`, id);
        walk(n.content ?? []);
      }
    };
    walk(content);
    return note;
  }

  private readEntry(note: VaultNote, key: string, value: FrontmatterValue) {
    const k = key.toLowerCase();
    const list = Array.isArray(value) ? value : [value];
    const text = list.join(', ');
    if (k === TITLE && text) note.title = text;
    else if (k === 'icon' && EMOJI.test(text)) note.icon = text;
    else if (k === 'tags' || k === 'tag') {
      const tags = Array.isArray(value) ? value : value.split(/[,\s]+/);
      note.tags.push(...tags.map(toTag).filter(Boolean));
    } else if (CREATED.has(k) && pastDate(text)) note.created = pastDate(text);
    else if (UPDATED.has(k) && pastDate(text)) note.updated = pastDate(text);
    // Alias gleich dem Titel schreibt unser Export für Obsidians Suche
    else if (k === 'aliases' && text === note.title) return;
    else if (text) note.props.set(key, list.map(unlink).join(', '));
  }
}

/** Tags als Zeile, übrige Eigenschaften in einem zugeklappten Bereich über dem Text */
export function noteText(note: VaultNote, known = new Set<string>()): PmNode[] {
  const out: PmNode[] = [];
  const text = (t: string, bold = false): PmNode => ({
    type: 'text',
    text: t,
    ...(bold ? { marks: [{ type: 'bold' }] } : {}),
  });
  if (note.tags.length && !known.has('tags'))
    out.push({ type: 'paragraph', content: [text(note.tags.map((t) => `#${t}`).join(' '))] });
  const props = [...note.props].filter(([k]) => !known.has(k));
  const inner: PmNode[] = note.rawYaml
    ? [
        {
          type: 'codeBlock',
          attrs: { language: 'yaml' },
          content: [text(note.rawYaml)],
        },
      ]
    : props.map(([k, v]) => ({ type: 'paragraph', content: [text(`${k}: `, true), text(v)] }));
  if (inner.length)
    out.push({
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [text('Eigenschaften')] },
        { type: 'detailsContent', content: inner },
      ],
    });
  return out;
}

const plain = (n: PmNode): string =>
  n.type === 'text' ? (n.text ?? '') : (n.content ?? []).map(plain).join('');

/** Überschriften vergleichen wie Obsidian: ohne Satzzeichen und Groß/Klein */
const headingKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Tag ohne Raute und ohne Leerzeichen */
const toTag = (t: string) =>
  t
    .trim()
    .replace(/^#/, '')
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_/-]/gu, '');

/** "[[Seite|Text]]" in einer Eigenschaft als lesbarer Text */
const unlink = (v: string) => {
  const link = parseWikiLink(v);
  return link ? (link.alias ?? posix.basename(link.target)) : v;
};

function pastDate(text: string): Date | null {
  if (!/^\d{4}-\d\d-\d\d/.test(text)) return null;
  const d = new Date(text.replace(/^(\S+) (\d)/, '$1T$2'));
  return !Number.isNaN(d.getTime()) && d.getTime() <= Date.now() && d.getFullYear() > 1970
    ? d
    : null;
}
