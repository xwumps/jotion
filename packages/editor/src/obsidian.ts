import type { Token, TokenizerExtension, Tokens } from 'marked';

/**
 * Besonderheiten von Obsidian-Markdown: Wikilinks, Hervorhebungen, Callouts und Frontmatter.
 * Gelesen und geschrieben wird in markdown.ts (Option `obsidian`).
 */

export interface WikiLink {
  /** Name oder Pfad der Seite bzw. Datei; leer bei [[#Abschnitt]] */
  target: string;
  /** Überschrift oder "^block" hinter # */
  anchor: string | null;
  /** Anzeigetext hinter | */
  alias: string | null;
  /** ![[…]] */
  embed: boolean;
}

export interface WikiToken extends Tokens.Generic {
  link: WikiLink;
}
export interface HighlightToken extends Tokens.Generic {
  inner: Token[];
}

export function parseWikiLink(raw: string): WikiLink | null {
  const m = /^(!?)\[\[([^[\]\n]+)\]\]$/.exec(raw);
  if (!m) return null;
  const pipe = m[2]!.search(/\\?\|/);
  const place = pipe < 0 ? m[2]! : m[2]!.slice(0, pipe);
  const alias = pipe < 0 ? null : m[2]!.slice(m[2]!.indexOf('|', pipe) + 1).trim() || null;
  const hash = place.indexOf('#');
  const target = (hash < 0 ? place : place.slice(0, hash)).trim();
  const anchor = hash < 0 ? null : place.slice(hash + 1).trim() || null;
  return target || anchor ? { target, anchor, alias, embed: !!m[1] } : null;
}

const wikiExt: TokenizerExtension = {
  name: 'obsWiki',
  level: 'inline',
  start: (src) => src.match(/!?\[\[/)?.index,
  tokenizer(src) {
    const raw = /^!?\[\[[^[\]\n]+\]\]/.exec(src)?.[0];
    const link = raw && parseWikiLink(raw);
    return link ? ({ type: 'obsWiki', raw, link } as WikiToken) : undefined;
  },
};

const highlightExt: TokenizerExtension = {
  name: 'obsHighlight',
  level: 'inline',
  start: (src) => src.match(/==/)?.index,
  tokenizer(src) {
    const m = /^==(?=[^\s=])([^\n]*?[^\s=])==(?!=)/.exec(src);
    if (!m) return undefined;
    return {
      type: 'obsHighlight',
      raw: m[0],
      inner: this.lexer.inlineTokens(m[1]!, []),
    } as HighlightToken;
  },
};

export const obsidianExtensions = [wikiExt, highlightExt];

// ---------------------------------------------------------------- Callouts

const CALLOUTS: [icon: string, ...types: string[]][] = [
  ['📝', 'note'],
  ['📋', 'abstract', 'summary', 'tldr'],
  ['ℹ️', 'info'],
  ['☑️', 'todo'],
  ['💡', 'tip', 'hint', 'important'],
  ['✅', 'success', 'check', 'done'],
  ['❓', 'question', 'help', 'faq'],
  ['⚠️', 'warning', 'caution', 'attention'],
  ['❌', 'failure', 'fail', 'missing'],
  ['🚨', 'danger', 'error'],
  ['🐛', 'bug'],
  ['📌', 'example'],
  ['💬', 'quote', 'cite'],
];
const ICON_BY_TYPE = new Map(CALLOUTS.flatMap(([icon, ...types]) => types.map((t) => [t, icon])));
const TYPE_BY_ICON = new Map(CALLOUTS.map(([icon, type]) => [icon, type!]));

export const calloutIcon = (type: string): string => ICON_BY_TYPE.get(type.toLowerCase()) ?? '📝';
/** Art eines Callouts nach seinem Symbol; ohne Entsprechung kommt das Symbol in den Titel */
export const calloutType = (icon: string): string | null => TYPE_BY_ICON.get(icon) ?? null;

/** "[!note]- Titel" am Anfang eines Zitats: Art, einklappbar, Titel und Rest */
export function parseCallout(
  quote: string,
): { type: string; foldable: boolean; title: string; body: string } | null {
  const m = /^\s*\[!([^\]\n]+)\]([+-]?)[ \t]*([^\n]*)(?:\n([\s\S]*))?$/.exec(quote);
  if (!m) return null;
  return {
    // "[!note|wide]": Zusätze von Themes weglassen
    type: m[1]!.split('|')[0]!.trim().toLowerCase(),
    foldable: !!m[2],
    title: m[3]!.trim(),
    body: m[4] ?? '',
  };
}

// ------------------------------------------------------------- Frontmatter

export type FrontmatterValue = string | string[];
export interface Frontmatter {
  /** Einträge in ihrer Reihenfolge; null, wenn das YAML verschachtelt oder kaputt ist */
  entries: [string, FrontmatterValue][] | null;
  /** YAML ohne die Trennlinien */
  raw: string;
  body: string;
}

/** YAML-Kopf ("---" in der ersten Zeile) abtrennen und die übliche flache Form lesen. */
export function splitFrontmatter(source: string): Frontmatter | null {
  const text = source.replace(/\r\n?/g, '\n');
  const m = /^\uFEFF?---[ \t]*\n(?:([\s\S]*?)\n)??---[ \t]*(?:\n|$)/.exec(text);
  if (!m) return null;
  const raw = m[1] ?? '';
  // Zwei Trennlinien um gewöhnlichen Text sind kein Frontmatter
  if (raw.trim() && !/^[^\s#][^:\n]*:(?:\s|$)/m.test(raw)) return null;
  return { entries: readYaml(raw), raw, body: text.slice(m[0].length) };
}

function readYaml(raw: string): [string, FrontmatterValue][] | null {
  const lines = raw.split('\n');
  const out: [string, FrontmatterValue][] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim() || line.startsWith('#')) continue;
    const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#[\]{}-][^:]*?)\s*:(?:\s+(.*))?$/.exec(
      line,
    );
    if (!m) return null;
    const key = scalar(m[1]!);
    let value = (m[2] ?? '').trim();
    if (/^#/.test(value)) value = '';
    const nested: string[] = [];
    while (i + 1 < lines.length && /^(?:\s+\S|-\s|-$|\s*$)/.test(lines[i + 1]!))
      nested.push(lines[++i]!);
    const filled = nested.filter((l) => l.trim());
    if (/^[|>][+-]?$/.test(value)) {
      const pad = Math.min(...filled.map((l) => /^\s*/.exec(l)![0].length));
      out.push([
        key,
        nested
          .map((l) => l.slice(pad))
          .join(value[0] === '|' ? '\n' : ' ')
          .trim(),
      ]);
    } else if (filled.length) {
      const items = filled.map((l) => /^\s*-\s+(.*)$/.exec(l)?.[1]);
      // Verschachtelte Objekte ("- name: x") bleiben Rohtext
      if (value || items.some((v) => v === undefined || /^[\w-]+:\s/.test(v))) return null;
      out.push([key, items.map((v) => scalar(v!))]);
    } else if (/^\[(?!\[).*\]$/.test(value)) {
      const parts = value.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+/g) ?? [];
      out.push([key, parts.map((p) => scalar(p.trim())).filter(Boolean)]);
    } else if (/^[{&*!]/.test(value)) return null;
    else out.push([key, scalar(value)]);
  }
  return out;
}

function scalar(raw: string): string {
  // Kommentar hinter einem Wert in Anführungszeichen
  const v = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')\s+#/.exec(raw)?.[1] ?? raw;
  if (/^".*"$/.test(v)) {
    try {
      return String(JSON.parse(v));
    } catch {
      return v.slice(1, -1);
    }
  }
  if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
  const plain = v.replace(/\s+#.*$/, '').trim();
  return /^(null|~)$/i.test(plain) ? '' : plain;
}

const PLAIN = /^\p{L}[\p{L}\p{N} _./()-]*$/u;
const AMBIGUOUS = /^(true|false|yes|no|on|off|null|y|n)$/i;
const quote = (v: string) =>
  (PLAIN.test(v) && !AMBIGUOUS.test(v) && v === v.trim()) ||
  /^\d{4}-\d\d-\d\d(T[\d:.]+Z?)?$/.test(v)
    ? v
    : JSON.stringify(v);

export function writeFrontmatter(
  entries: [string, string | number | boolean | string[]][],
): string {
  if (!entries.length) return '';
  const lines = entries.map(([k, v]) =>
    Array.isArray(v)
      ? `${quote(k)}:${v.length ? v.map((x) => `\n  - ${quote(x)}`).join('') : ' []'}`
      : `${quote(k)}: ${typeof v === 'string' ? quote(v) : String(v)}`,
  );
  return `---\n${lines.join('\n')}\n---\n`;
}
