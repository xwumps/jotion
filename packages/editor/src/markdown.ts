import { Marked, type Token, type TokenizerExtension, type Tokens } from 'marked';
import {
  calloutIcon,
  calloutType,
  type HighlightToken,
  obsidianExtensions,
  parseCallout,
  type WikiLink,
  type WikiToken,
} from './obsidian';
import { contentColor, isoDay, isoTime, percent } from './nodes/widgets';
import { pageIdFromHref, type PmNode } from './projection';

export * from './obsidian';

/**
 * Phase 12: Markdown ↔ ProseMirror-JSON und HTML-Export, ohne DOM (läuft im Server).
 * Import: GFM mit Überschriften, Listen, To-dos, Zitaten, Code, Tabellen, Trennlinien, Bildern,
 * Links und Inline-Formatierung. Roh-HTML wird als Text übernommen (kein Einschleusen).
 */

type Mark = NonNullable<PmNode['marks']>[number];

export interface MarkdownImportOptions {
  /** Bildquelle auflösen (z. B. relative Pfade aus einem ZIP); null = Bild weglassen */
  resolveImage?: (src: string) => string | null;
  /** Linkziel umschreiben (z. B. relative Links auf andere Dateien des Imports) */
  resolveLink?: (href: string) => string | null;
  /** Obsidian-Vault: [[Wikilinks]], ==Hervorhebungen==, Callouts, einfache Umbrüche */
  obsidian?: {
    /** Knoten für einen Wikilink (Text, Erwähnung oder Block); null: Text bleibt stehen */
    wiki: (link: WikiLink) => PmNode | null;
  };
}

const SAFE_URL = /^(https?:|mailto:|tel:|\/)/i;

// Notion-Export und eigener Export: Callouts als <aside>, Toggles als <details>, Formeln als $…$
type JtToken = Tokens.Generic & {
  inner?: Token[];
  summary?: Token[];
  icon?: string;
  latex?: string;
};
const ICON =
  /^(?:<img\b[^>]*>\s*|((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍(?:\p{Extended_Pictographic}|\p{Regional_Indicator})|\p{Emoji_Modifier}|\p{Regional_Indicator})*)\s*)/u;

const asideExt: TokenizerExtension = {
  name: 'jtAside',
  level: 'block',
  start: (src) => src.match(/<aside>/i)?.index,
  tokenizer(src) {
    const m = /^ {0,3}<aside>([\s\S]*?)<\/aside>[^\n]*(?:\n+|$)/i.exec(src);
    if (!m) return undefined;
    let body = m[1]!.replace(/^\s*\n/, '').trim();
    const icon = ICON.exec(body);
    if (icon) body = body.slice(icon[0].length);
    return {
      type: 'jtAside',
      raw: m[0],
      icon: icon?.[1],
      inner: this.lexer.blockTokens(body, []),
    } as JtToken;
  },
};

const detailsExt: TokenizerExtension = {
  name: 'jtDetails',
  level: 'block',
  start: (src) => src.match(/<details>/i)?.index,
  tokenizer(src) {
    const m =
      /^ {0,3}<details(?:\s+open)?>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>[^\n]*(?:\n+|$)/i.exec(
        src,
      );
    if (!m) return undefined;
    // Toggle-Überschrift: <summary><h2>Titel</h2></summary>
    let title = m[1]!.trim();
    let level = 0;
    const h = /^<h([1-3])>([\s\S]*)<\/h\1>$/i.exec(title);
    if (h) {
      level = Number(h[1]);
      title = h[2]!.trim();
    }
    return {
      type: 'jtDetails',
      raw: m[0],
      level,
      summary: this.lexer.inlineTokens(title, []),
      inner: this.lexer.blockTokens(m[2]!.trim(), []),
    } as JtToken;
  },
};

/**
 * Blöcke ohne Gegenstück in Markdown (Reiter, Countdown, Fortschritt, Quiz): lesbarer Text zwischen
 * unsichtbaren Kommentaren, damit andere Programme sie sinnvoll zeigen und der Import sie erkennt.
 */
type WidgetToken = Tokens.Generic & {
  name: string;
  options: Record<string, string>;
  /** Inhalt; bei Reitern je Reiter ein Eintrag */
  parts: Token[][];
};
const WIDGET_OPEN = /^ {0,3}<!-- (tabs|countdown|progress|quiz)((?: [a-z]+=[\w-]+)*) -->[ \t]*\n/;

const widgetExt: TokenizerExtension = {
  name: 'jtWidget',
  level: 'block',
  start: (src) => src.match(/<!-- (?:tabs|countdown|progress|quiz)[ a-z]/)?.index,
  tokenizer(src) {
    const m = WIDGET_OPEN.exec(src);
    if (!m) return undefined;
    const name = m[1]!;
    // Zeilenweise bis zum passenden Ende; Kommentare in Codeblöcken und inneren Reitern zählen nicht
    const parts: string[][] = [[]];
    let depth = 1;
    let fence = '';
    let end = m[0].length;
    while (depth && end < src.length) {
      const nl = src.indexOf('\n', end);
      const next = nl < 0 ? src.length : nl + 1;
      const line = src.slice(end, next).replace(/\n$/, '');
      end = next;
      const mark = /^ *(`{3,}|~{3,})/.exec(line)?.[1];
      if (mark && !fence) fence = mark;
      else if (mark && mark.startsWith(fence)) fence = '';
      else if (!fence) {
        const text = line.trim();
        if (text.startsWith(`<!-- ${name}`)) depth++;
        else if (text === `<!-- /${name} -->`) depth--;
        else if (depth === 1 && name === 'tabs' && text === '<!-- tab -->') {
          parts.push([]);
          continue;
        }
      }
      if (depth) parts.at(-1)!.push(line);
    }
    if (depth) return undefined;
    // Leerzeilen danach gehören wie bei anderen Blöcken dazu
    end += /^(?:[ \t]*\n)*/.exec(src.slice(end))![0].length;
    return {
      type: 'jtWidget',
      raw: src.slice(0, end),
      name,
      options: Object.fromEntries((m[2]!.match(/[a-z]+=[\w-]+/g) ?? []).map((x) => x.split('='))),
      parts: (name === 'tabs' ? parts.slice(1) : parts).map((lines) =>
        this.lexer.blockTokens(lines.join('\n').trim(), []),
      ),
    } as WidgetToken;
  },
};

const mathBlockExt: TokenizerExtension = {
  name: 'jtMathBlock',
  level: 'block',
  start: (src) => src.match(/\$\$/)?.index,
  tokenizer(src) {
    const m = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/.exec(src);
    if (!m) return undefined;
    return { type: 'jtMathBlock', raw: m[0], latex: m[1]!.trim() } as JtToken;
  },
};

const mathInlineExt: TokenizerExtension = {
  name: 'jtMathInline',
  level: 'inline',
  start: (src) => (src.indexOf('$') >= 0 ? src.indexOf('$') : undefined),
  tokenizer(src) {
    // Kein Leerzeichen innen am Rand und keine Ziffer danach: "5 $ und 10 $" bleibt Text
    const m = /^\$(?!\s)([^$\n]*?[^\s\\])\$(?!\d)/.exec(src);
    if (!m) return undefined;
    return { type: 'jtMathInline', raw: m[0], latex: m[1] } as JtToken;
  },
};

const parser = new Marked({ gfm: true });
parser.use({ extensions: [asideExt, detailsExt, widgetExt, mathBlockExt, mathInlineExt] });
const obsidianParser = new Marked({ gfm: true, breaks: true });
obsidianParser.use({
  extensions: [asideExt, detailsExt, widgetExt, mathBlockExt, mathInlineExt, ...obsidianExtensions],
});

const isInline = (n: PmNode) => n.type === 'text' || n.type === 'mention';

function inline(tokens: Token[] | undefined, marks: Mark[], o: MarkdownImportOptions): PmNode[] {
  const out: PmNode[] = [];
  const text = (t: string, m: Mark[]) => {
    if (!t) return;
    out.push(m.length ? { type: 'text', text: t, marks: m } : { type: 'text', text: t });
  };
  for (const tok of tokens ?? []) {
    switch (tok.type) {
      case 'text':
      case 'escape':
        if ('tokens' in tok && tok.tokens?.length) out.push(...inline(tok.tokens, marks, o));
        else text(decode((tok as Tokens.Text).text), marks);
        break;
      case 'strong':
        out.push(...inline(tok.tokens, [...marks, { type: 'bold' }], o));
        break;
      case 'em':
        out.push(...inline(tok.tokens, [...marks, { type: 'italic' }], o));
        break;
      case 'del':
        out.push(...inline(tok.tokens, [...marks, { type: 'strike' }], o));
        break;
      case 'codespan':
        // Im Editor schließt Code alle anderen Formatierungen aus (sonst ungültiger Inhalt)
        text(decode(tok.text), [{ type: 'code' }]);
        break;
      case 'br':
        out.push({ type: 'hardBreak' });
        break;
      case 'link': {
        const href = o.resolveLink ? o.resolveLink(tok.href) : tok.href;
        const safe = href && SAFE_URL.test(href) ? href : null;
        out.push(
          ...inline(
            tok.tokens,
            safe ? [...marks, { type: 'link', attrs: { href: safe } }] : marks,
            o,
          ),
        );
        break;
      }
      case 'jtMathInline':
        out.push({ type: 'mathInline', attrs: { latex: (tok as JtToken).latex ?? '' } });
        break;
      case 'obsWiki': {
        const node = o.obsidian?.wiki((tok as WikiToken).link);
        if (!node) text(tok.raw, marks);
        else if (node.type === 'text')
          out.push({ ...node, marks: [...marks, ...(node.marks ?? [])] });
        else if (isInline(node)) out.push(node);
        // Block mitten im Fließtext (z. B. Bild in einer Tabelle): als Link
        else if (typeof node.attrs?.src === 'string')
          text(String(node.attrs.caption || node.attrs.name || tok.raw), [
            ...marks,
            { type: 'link', attrs: { href: node.attrs.src } },
          ]);
        else {
          const id = node.attrs?.pageId ?? node.attrs?.databaseId;
          out.push({ type: 'mention', attrs: { kind: 'page', targetId: id } });
        }
        break;
      }
      case 'obsHighlight':
        out.push(
          ...inline(
            (tok as HighlightToken).inner,
            [...marks, { type: 'backgroundColor', attrs: { color: 'yellow' } }],
            o,
          ),
        );
        break;
      case 'image':
        // Bilder im Fließtext: als Text (Bilder sind Blöcke, siehe paragraph)
        text(tok.text || tok.href, marks);
        break;
      case 'html':
        text(tok.raw, marks);
        break;
      default:
        if ('text' in tok && typeof tok.text === 'string') text(decode(tok.text), marks);
    }
  }
  return mergeText(out);
}

/** Benachbarte Textstücke mit gleichen Marks zusammenfassen (z. B. nach "\$"). */
function mergeText(nodes: PmNode[]): PmNode[] {
  const out: PmNode[] = [];
  for (const n of nodes) {
    const prev = out.at(-1);
    if (
      prev?.type === 'text' &&
      n.type === 'text' &&
      JSON.stringify(prev.marks ?? []) === JSON.stringify(n.marks ?? [])
    )
      out[out.length - 1] = { ...prev, text: (prev.text ?? '') + (n.text ?? '') };
    else out.push(n);
  }
  return out;
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

const paragraph = (content: PmNode[]): PmNode =>
  content.length ? { type: 'paragraph', content } : { type: 'paragraph' };

/** Bild als Block, sofern die Quelle auflösbar ist */
function imageBlock(img: Tokens.Image, o: MarkdownImportOptions): PmNode | null {
  const src = o.resolveImage ? o.resolveImage(img.href) : SAFE_URL.test(img.href) ? img.href : null;
  return src ? { type: 'image', attrs: { src, caption: img.text || '' } } : null;
}

/**
 * Obsidian: ein Absatz kann Bilder und Einbettungen zwischen dem Text enthalten. Sie werden eigene
 * Blöcke, der Text davor und dahinter eigene Absätze.
 */
function obsidianParagraph(tokens: Token[], o: MarkdownImportOptions): PmNode[] {
  const out: PmNode[] = [];
  let run: Token[] = [];
  const flush = () => {
    const nodes = inline(run, [], o);
    run = [];
    while (nodes[0]?.type === 'hardBreak') nodes.shift();
    while (nodes.at(-1)?.type === 'hardBreak') nodes.pop();
    if (nodes.some((n) => n.type !== 'text' || n.text?.trim())) out.push(paragraph(nodes));
  };
  for (const tok of tokens) {
    const node =
      tok.type === 'image'
        ? imageBlock(tok as Tokens.Image, o)
        : tok.type === 'obsWiki'
          ? o.obsidian!.wiki((tok as WikiToken).link)
          : null;
    if (!node || isInline(node)) {
      run.push(tok);
      continue;
    }
    flush();
    out.push(node);
  }
  flush();
  return out;
}

/** "Text ^kennung" am Blockende: Kennung abtrennen, der Import macht daraus eine Block-ID */
function takeBlockRef(node: PmNode): PmNode {
  const last = node.content?.at(-1);
  const m = last?.type === 'text' && !last.marks?.length ? BLOCK_REF.exec(last.text ?? '') : null;
  if (!m) return node;
  const text = last!.text!.slice(0, m.index);
  const content = [...node.content!.slice(0, -1), ...(text ? [{ ...last!, text }] : [])];
  while (content.at(-1)?.type === 'hardBreak') content.pop();
  return { ...node, attrs: { ...node.attrs, blockRef: m[1]! }, content };
}
const BLOCK_REF = /(?:^|\s+)\^([A-Za-z0-9-]+)\s*$/;

function obsidianCallout(quote: string, o: MarkdownImportOptions): PmNode | null {
  const c = parseCallout(quote);
  if (!c) return null;
  const body = blocks(obsidianParser.lexer(c.body), o);
  const title = inline(obsidianParser.Lexer.lexInline(c.title, obsidianParser.defaults), [], o);
  const known = calloutIcon(c.type);
  if (c.foldable) {
    const level = /^h([1-3])$/.exec(c.type)?.[1];
    const prefix = c.type === 'note' || level ? '' : `${known} `;
    return {
      type: 'details',
      content: [
        {
          type: 'detailsSummary',
          ...(level ? { attrs: { level: Number(level) } } : {}),
          content: mergeText([...(prefix ? [{ type: 'text', text: prefix }] : []), ...title]),
        },
        { type: 'detailsContent', content: nonEmpty(body) },
      ],
    };
  }
  // Eigenes Symbol am Anfang des Titels (so schreibt es unser Export)
  const first = title[0];
  const icon = first?.type === 'text' ? ICON.exec(first.text ?? '')?.[1] : undefined;
  if (icon) {
    const rest = first!.text!.slice(ICON.exec(first!.text!)![0].length);
    if (rest) title[0] = { ...first!, text: rest };
    else title.shift();
  }
  const bold = title.map((n) =>
    n.type === 'text' ? { ...n, marks: [{ type: 'bold' }, ...(n.marks ?? [])] } : n,
  );
  return {
    type: 'callout',
    attrs: { icon: icon ?? known },
    content: nonEmpty([...(bold.length ? [paragraph(bold)] : []), ...body]),
  };
}

/** "**Titel**: Rest" eines Countdowns oder Fortschritts in Titel und Rest zerlegen */
function titleAndRest(nodes: PmNode[]): { title: string; rest: string } {
  const line = nodes[0]?.content ?? [];
  const isTitle = (n: PmNode) => !!n.marks?.some((m) => m.type === 'bold');
  return {
    title: line.filter(isTitle).map(textOf).join('').trim(),
    rest: line
      .filter((n) => !isTitle(n))
      .map(textOf)
      .join(''),
  };
}

function widget(tok: WidgetToken, o: MarkdownImportOptions): PmNode {
  const color = contentColor(tok.options.color);
  if (tok.name === 'tabs') {
    const tabs = tok.parts.map((tokens) => {
      const content = blocks(tokens, o);
      const title = content[0]?.type === 'heading' ? textOf(content.shift()!) : '';
      return { type: 'tab', attrs: { title }, content: nonEmpty(content) };
    });
    return {
      type: 'tabs',
      content: tabs.length ? tabs : [{ type: 'tab', attrs: { title: '' }, content: nonEmpty([]) }],
    };
  }
  const content = blocks(tok.parts[0] ?? [], o);
  if (tok.name === 'quiz') {
    const inlineOf = (nodes: PmNode[] = []) =>
      nodes
        .filter((n) => n.type === 'paragraph' && n.content?.length)
        .flatMap((n, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...n.content!]);
    const row = (type: string, inner: PmNode[], attrs?: PmNode['attrs']): PmNode => ({
      type,
      ...(attrs ? { attrs } : {}),
      ...(inner.length ? { content: inner } : {}),
    });
    const answers = content
      .filter((n) => n.type === 'taskList')
      .flatMap((n) => n.content ?? [])
      .map((i) => row('quizAnswer', inlineOf(i.content), { correct: !!i.attrs?.checked }));
    return {
      type: 'quiz',
      content: [
        row('quizQuestion', inlineOf(content)),
        ...(answers.length ? answers : [row('quizAnswer', [])]),
        row(
          'quizExplanation',
          inlineOf(content.filter((n) => n.type === 'blockquote').flatMap((n) => n.content ?? [])),
        ),
      ],
    };
  }
  const { title, rest } = titleAndRest(content);
  if (tok.name === 'countdown') {
    const m = /(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(rest);
    return {
      type: 'countdown',
      attrs: { title, date: isoDay(m?.[1]), time: isoTime(m?.[2]), color },
    };
  }
  const tasks = tok.options.mode === 'tasks';
  return {
    type: 'progress',
    attrs: {
      title,
      value: tasks ? 0 : percent(/(\d+)\s*%/.exec(rest)?.[1] ?? 0),
      mode: tasks ? 'tasks' : 'manual',
      shape: tok.options.shape === 'ring' ? 'ring' : 'bar',
      color,
    },
  };
}

function blocks(tokens: Token[], o: MarkdownImportOptions): PmNode[] {
  const out: PmNode[] = [];
  /** Obsidian: Kennung am Ende übernehmen; steht sie allein, gehört sie zum Block davor */
  const push = (...nodes: PmNode[]) => {
    for (const n of nodes) {
      const node = o.obsidian ? takeBlockRef(n) : n;
      const prev = out.at(-1);
      if (node !== n && !node.content?.length && prev)
        out[out.length - 1] = { ...prev, attrs: { ...prev.attrs, ...node.attrs } };
      else out.push(node);
    }
  };
  for (const tok of tokens) {
    switch (tok.type) {
      case 'heading':
        push({
          type: 'heading',
          attrs: { level: Math.min(3, tok.depth) },
          content: inline(tok.tokens, [], o),
        });
        break;
      case 'paragraph': {
        if (o.obsidian) {
          push(...obsidianParagraph(tok.tokens ?? [], o));
          break;
        }
        // Absatz nur aus Bildern: Bildblöcke
        const imgs = (tok.tokens ?? []).filter((t) => t.type === 'image') as Tokens.Image[];
        const rest = (tok.tokens ?? []).filter(
          (t) => t.type !== 'image' && !(t.type === 'text' && !t.raw.trim()),
        );
        if (imgs.length && !rest.length) {
          for (const img of imgs) {
            const node = imageBlock(img, o);
            if (node) out.push(node);
          }
          break;
        }
        out.push(paragraph(inline(tok.tokens, [], o)));
        break;
      }
      case 'text':
        if (o.obsidian && tok.tokens) {
          push(...obsidianParagraph(tok.tokens, o));
          break;
        }
        out.push(
          paragraph(
            inline(tok.tokens ?? [{ type: 'text', raw: tok.raw, text: tok.text } as Token], [], o),
          ),
        );
        break;
      case 'blockquote': {
        const callout = o.obsidian ? obsidianCallout(tok.text, o) : null;
        if (callout) {
          out.push(callout);
          break;
        }
        out.push({ type: 'blockquote', content: nonEmpty(blocks(tok.tokens ?? [], o)) });
        break;
      }
      case 'code':
        out.push({
          type: 'codeBlock',
          attrs: { language: tok.lang?.split(/\s/)[0] || null },
          ...(tok.text ? { content: [{ type: 'text', text: tok.text }] } : {}),
        });
        break;
      case 'hr':
        out.push({ type: 'horizontalRule' });
        break;
      case 'list': {
        // Gemischte Listen aufteilen: To-dos und normale Einträge sind im Editor eigene Listen
        const runs: Tokens.ListItem[][] = [];
        for (const i of tok.items as Tokens.ListItem[])
          if (runs.at(-1)?.[0]!.task === i.task) runs.at(-1)!.push(i);
          else runs.push([i]);
        let start = Number(tok.start) || 1;
        for (const run of runs) {
          const isTask = run[0]!.task;
          const items = run.map((i) => {
            const content = nonEmpty(
              blocks(
                i.tokens.filter((t) => t.type !== 'checkbox'),
                o,
              ),
            );
            // Listeneinträge beginnen im Editor immer mit einem Absatz
            if (content[0]!.type !== 'paragraph') content.unshift({ type: 'paragraph' });
            return isTask
              ? { type: 'taskItem', attrs: { checked: !!i.checked }, content }
              : { type: 'listItem', content };
          });
          out.push({
            type: isTask ? 'taskList' : tok.ordered ? 'orderedList' : 'bulletList',
            ...(tok.ordered && !isTask && start !== 1 ? { attrs: { start } } : {}),
            content: items,
          });
          start += run.length;
        }
        break;
      }
      case 'table': {
        const cell = (c: Tokens.TableCell, header: boolean): PmNode => ({
          type: header ? 'tableHeader' : 'tableCell',
          content: [paragraph(inline(c.tokens, [], o))],
        });
        out.push({
          type: 'table',
          content: [
            { type: 'tableRow', content: tok.header.map((c: Tokens.TableCell) => cell(c, true)) },
            ...tok.rows.map((r: Tokens.TableCell[]) => ({
              type: 'tableRow',
              content: r.map((c) => cell(c, false)),
            })),
          ],
        });
        break;
      }
      case 'jtAside': {
        const t = tok as JtToken;
        out.push({
          type: 'callout',
          attrs: { icon: t.icon || '💡' },
          content: nonEmpty(blocks(t.inner ?? [], o)),
        });
        break;
      }
      case 'jtDetails': {
        const t = tok as JtToken;
        out.push({
          type: 'details',
          content: [
            {
              type: 'detailsSummary',
              ...(t.level ? { attrs: { level: t.level } } : {}),
              content: inline(t.summary, [], o),
            },
            { type: 'detailsContent', content: nonEmpty(blocks(t.inner ?? [], o)) },
          ],
        });
        break;
      }
      case 'jtWidget':
        out.push(widget(tok as WidgetToken, o));
        break;
      case 'jtMathBlock':
        out.push({ type: 'mathBlock', attrs: { latex: (tok as JtToken).latex ?? '' } });
        break;
      case 'html':
        if (tok.text.trim()) out.push(paragraph([{ type: 'text', text: tok.text.trim() }]));
        break;
      case 'space':
        break;
      default:
        if ('text' in tok && typeof tok.text === 'string' && tok.text.trim())
          out.push(paragraph([{ type: 'text', text: tok.text }]));
    }
  }
  return out;
}

const nonEmpty = (nodes: PmNode[]): PmNode[] => (nodes.length ? nodes : [{ type: 'paragraph' }]);

/** Markdown in Blöcke; die erste H1 kann als Titel dienen (titleFromHeading). */
export function markdownToPm(
  text: string,
  o: MarkdownImportOptions & { titleFromHeading?: boolean } = {},
): { title: string | null; content: PmNode[] } {
  const tokens = (o.obsidian ? obsidianParser : parser).lexer(text.replace(/\r\n?/g, '\n'));
  let title: string | null = null;
  if (o.titleFromHeading) {
    const i = tokens.findIndex((t) => t.type !== 'space');
    const first = tokens[i];
    if (first?.type === 'heading' && first.depth === 1) {
      title = decode(first.text).trim();
      tokens.splice(i, 1);
    }
  }
  return { title, content: blocks(tokens, o) };
}

// ------------------------------------------------------------------ Export

export interface ExportOptions {
  /** Ziel einer Seiten-Referenz (Unterseite, Link zu Seite) */
  pageLink?: (pageId: string) => { title: string; href: string } | null;
  /** Bild- und Dateiquellen umschreiben (z. B. auf Dateien im ZIP) */
  mediaSrc?: (src: string) => string;
  /** Obsidian-Vault statt GFM: Wikilinks, Hervorhebungen, Callouts, Tags unverändert */
  obsidian?: {
    /** Fertiger Wikilink auf eine Seite; null, wenn sie nicht mit exportiert wird */
    page: (
      id: string,
      link: { alias?: string; blockId?: string | null; embed?: boolean },
    ) => string | null;
    /** Fertige Einbettung einer eigenen Datei; null bei externen Adressen */
    media: (src: string, media: { type: string; label: string }) => string | null;
  };
  /** To-dos der ganzen Seite für den automatischen Fortschritt; setzen die Seiten-Exporte selbst */
  tasks?: { done: number; total: number };
}

/** Beim Export einer ganzen Seite die To-dos zählen, sofern ein Fortschritt sie anzeigt */
function withTasks(content: PmNode[], o: ExportOptions): ExportOptions {
  const tasks = { done: 0, total: 0 };
  let needed = false;
  const visit = (n: PmNode) => {
    if (n.type === 'progress' && n.attrs?.mode === 'tasks') needed = true;
    if (n.type === 'taskItem') {
      tasks.total++;
      if (n.attrs?.checked) tasks.done++;
    }
    n.content?.forEach(visit);
  };
  content.forEach(visit);
  return needed ? { ...o, tasks } : o;
}

/** Stand eines Fortschritts als Text */
function progressText(a: Record<string, unknown>, o: ExportOptions): string {
  if (a.mode !== 'tasks') return `${percent(a.value)} %`;
  return o.tasks ? `${o.tasks.done} von ${o.tasks.total} To-dos` : 'aus den To-dos der Seite';
}

/** Zeile "Titel: Wert" der Blöcke Countdown und Fortschritt */
const widgetLine = (n: PmNode, o: ExportOptions): { title: string; value: string } => {
  const a = n.attrs ?? {};
  return {
    title: String(a.title ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
    value:
      n.type === 'countdown'
        ? [isoDay(a.date), isoDay(a.date) && isoTime(a.time)].filter(Boolean).join(' ')
        : progressText(a, o),
  };
};

const textOf = (n: PmNode): string =>
  n.type === 'text' ? (n.text ?? '') : (n.content ?? []).map(textOf).join('');

/** Marks dürfen nicht an Leerzeichen grenzen ("**fett **" bliebe Text) */
const wrap = (t: string, mark: string) => {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t)!;
  return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : t;
};

/** Nur maskieren, was Obsidian sonst auswertet: #tags, [[Links]] und a_b bleiben lesbar */
const escObsidian = (text: string) =>
  text
    .split(/(!?\[\[[^[\]\n]+\]\])/)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/[\\`*$]/g, '\\$&')
            .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
            .replace(/==|~~|%%/g, (m) => `\\${m[0]}\\${m[1]}`)
            .replace(/<(?=[a-z/!])/gi, '\\<')
            .replace(/\[(?=[^\]\n]*\]\()/g, '\\['),
    )
    .join('');

/** Zeilen, die sonst als Überschrift, Zitat, Liste oder Trennlinie gelesen würden */
const escLineStart = (text: string) =>
  text
    .replace(/^(\s*)(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|-{3,}$|={3,}$|\|)/gm, '$1\\$2')
    .replace(/^(\s*\d{1,9})([.)])(?=\s|$)/gm, '$1\\$2');

function mdInline(nodes: PmNode[] | undefined, o: ExportOptions): string {
  let out = '';
  for (const n of nodes ?? []) {
    if (n.type === 'hardBreak') {
      out += o.obsidian ? '\n' : '  \n';
      continue;
    }
    if (n.type === 'mention') {
      const a = n.attrs ?? {};
      if (o.obsidian && a.kind === 'page' && typeof a.targetId === 'string') {
        out += o.obsidian.page(a.targetId, {}) ?? '@';
        continue;
      }
      const ref =
        a.kind === 'page' && typeof a.targetId === 'string' ? o.pageLink?.(a.targetId) : null;
      out += ref ? `[${ref.title}](${ref.href})` : `@${String(a.label ?? a.date ?? '')}`;
      continue;
    }
    if (n.type === 'mathInline') {
      out += `$${String(n.attrs?.latex ?? '')}$`;
      continue;
    }
    if (n.type !== 'text') {
      out += mdInline(n.content, o);
      continue;
    }
    let t = o.obsidian
      ? escObsidian(n.text ?? '')
      : (n.text ?? '').replace(/([\\`*_[\]#<>|$])/g, '\\$1');
    const marks = n.marks ?? [];
    if (marks.some((m) => m.type === 'code')) t = `\`${n.text ?? ''}\``;
    if (marks.some((m) => m.type === 'bold')) t = wrap(t, '**');
    if (marks.some((m) => m.type === 'italic')) t = wrap(t, '*');
    if (marks.some((m) => m.type === 'strike')) t = wrap(t, '~~');
    if (o.obsidian && marks.some((m) => m.type === 'backgroundColor')) t = wrap(t, '==');
    const link = marks.find((m) => m.type === 'link');
    const href = String(link?.attrs?.href ?? '');
    const target = o.obsidian ? pageIdFromHref(href) : null;
    const wiki =
      target &&
      o.obsidian!.page(target, {
        alias: t,
        blockId: href.includes('#') ? decodeURIComponent(href.split('#')[1]!) : null,
      });
    if (wiki) t = wiki;
    else if (link) t = `[${t}](${String(link.attrs?.href ?? '')})`;
    out += t;
  }
  return out;
}

function mdBlocks(nodes: PmNode[], o: ExportOptions, indent = ''): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    const a = n.attrs ?? {};
    switch (n.type) {
      case 'paragraph':
        out.push(
          indent + (o.obsidian ? escLineStart(mdInline(n.content, o)) : mdInline(n.content, o)),
        );
        break;
      case 'heading':
        out.push(`${indent}${'#'.repeat(Number(a.level) || 1)} ${mdInline(n.content, o)}`);
        break;
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        (n.content ?? []).forEach((item, i) => {
          const marker =
            n.type === 'orderedList'
              ? `${(Number(a.start) || 1) + i}.`
              : n.type === 'taskList'
                ? `- [${item.attrs?.checked ? 'x' : ' '}]`
                : '-';
          // Eng gesetzte Liste: Fortsetzungszeilen unter den Text des Eintrags einrücken
          const pad = ' '.repeat(n.type === 'taskList' ? 2 : marker.length + 1);
          const lines = mdBlocks(item.content ?? [], o)
            .join('\n')
            .split('\n')
            .filter((l) => l !== '');
          lines.forEach((l, j) =>
            out.push(j === 0 ? `${indent}${marker} ${l}` : `${indent}${pad}${l}`),
          );
        });
        out.push('');
        continue;
      case 'blockquote': {
        const lines = mdBlocks(n.content ?? [], o)
          .join('\n')
          .trim()
          .split('\n');
        for (const line of lines) out.push(`${indent}> ${line}`.trimEnd());
        break;
      }
      case 'callout': {
        if (o.obsidian) {
          out.push(...obsidianBox(n, o, indent));
          break;
        }
        // Wie Notion: <aside> mit Icon am Anfang, Inhalt als Markdown
        const body = mdBlocks(n.content ?? [], o)
          .join('\n')
          .trim();
        const icon = a.icon ? `${String(a.icon)} ` : '';
        out.push(`${indent}<aside>`);
        for (const line of `${icon}${body}`.split('\n')) out.push(`${indent}${line}`.trimEnd());
        out.push(`${indent}</aside>`);
        break;
      }
      case 'codeBlock':
        out.push(`${indent}\`\`\`${String(a.language ?? '')}\n${textOf(n)}\n${indent}\`\`\``);
        break;
      case 'horizontalRule':
        out.push(`${indent}---`);
        break;
      case 'image':
      case 'video':
      case 'audio':
      case 'file':
      case 'pdf': {
        const own =
          typeof a.src === 'string' &&
          o.obsidian?.media(a.src, { type: n.type, label: String(a.caption || '') });
        if (own) {
          out.push(indent + own);
          break;
        }
        const src = typeof a.src === 'string' ? (o.mediaSrc?.(a.src) ?? a.src) : '';
        if (!src) break;
        const label = String(a.caption || a.name || n.type);
        out.push(
          n.type === 'image' ? `${indent}![${label}](${src})` : `${indent}[${label}](${src})`,
        );
        break;
      }
      case 'bookmark':
      case 'embed':
        if (a.url) out.push(`${indent}<${String(a.url)}>`);
        break;
      case 'subpage':
      case 'pageLink':
      case 'database': {
        // Eingebettete Datenbank wie in Notion als Link auf ihre CSV-Datei
        const target = n.type === 'database' ? a.databaseId : a.pageId;
        if (o.obsidian && typeof target === 'string') {
          const link = o.obsidian.page(target, { embed: n.type === 'database' });
          if (link) out.push(indent + link);
          break;
        }
        const ref = typeof target === 'string' ? o.pageLink?.(target) : null;
        if (ref) out.push(`${indent}[${ref.title}](${ref.href})`);
        break;
      }
      case 'mathBlock':
        out.push(`${indent}$$\n${String(a.latex ?? '')}\n$$`);
        break;
      case 'details': {
        if (o.obsidian) {
          out.push(...obsidianBox(n, o, indent));
          break;
        }
        const summary = n.content?.find((c) => c.type === 'detailsSummary');
        const body = n.content?.find((c) => c.type === 'detailsContent');
        out.push(`${indent}<details>`);
        const title = mdInline(summary?.content, o);
        const level = Number(summary?.attrs?.level) || 0;
        out.push(
          `${indent}<summary>${level ? `<h${level}>${title}</h${level}>` : title}</summary>`,
        );
        out.push('');
        out.push(...mdBlocks(body?.content ?? [], o, indent));
        out.push(`${indent}</details>`);
        break;
      }
      case 'tabs': {
        out.push(`${indent}<!-- tabs -->`);
        for (const tab of n.content ?? []) {
          const title = String(tab.attrs?.title ?? '');
          out.push(`${indent}<!-- tab -->`);
          out.push(
            `${indent}### ${mdInline(title ? [{ type: 'text', text: title }] : [], o)}`.trimEnd(),
          );
          out.push('', ...mdBlocks(tab.content ?? [], o, indent));
        }
        out.push(`${indent}<!-- /tabs -->`);
        break;
      }
      case 'countdown':
      case 'progress': {
        const { title, value } = widgetLine(n, o);
        const options = [
          a.mode === 'tasks' ? ' mode=tasks' : '',
          a.shape === 'ring' ? ' shape=ring' : '',
          contentColor(a.color) !== 'default' ? ` color=${contentColor(a.color)}` : '',
        ].join('');
        const bold = title
          ? mdInline([{ type: 'text', text: title, marks: [{ type: 'bold' }] }], o)
          : '';
        out.push(`${indent}<!-- ${n.type}${options} -->`);
        if (bold || value) out.push(indent + [bold, value].filter(Boolean).join(': '));
        out.push(`${indent}<!-- /${n.type} -->`);
        break;
      }
      case 'quiz': {
        const rows = (type: string) =>
          (n.content ?? [])
            .filter((c) => c.type === type)
            .map((c) => ({ text: mdInline(c.content, o), correct: !!c.attrs?.correct }))
            .filter((c) => c.text.trim());
        out.push(`${indent}<!-- quiz -->`);
        for (const q of rows('quizQuestion')) out.push(indent + q.text, '');
        for (const c of rows('quizAnswer'))
          out.push(
            `${indent}- [${c.correct ? 'x' : ' '}] ${c.text.replace(/\n/g, `\n${indent}  `)}`,
          );
        for (const e of rows('quizExplanation'))
          out.push('', ...e.text.split('\n').map((l) => `${indent}> ${l}`));
        out.push('', `${indent}<!-- /quiz -->`);
        break;
      }
      case 'table': {
        const rows = (n.content ?? []).map((r) =>
          (r.content ?? []).map((c) =>
            mdInline(
              (c.content ?? []).flatMap((p) => p.content ?? []),
              o,
            )
              .replace(/\n/g, ' ')
              // Auch der Strich in [[Seite|Text]] würde sonst die Zelle teilen
              .replace(/(?<!\\)\|/g, o.obsidian ? '\\|' : '|'),
          ),
        );
        if (!rows.length) break;
        const width = Math.max(...rows.map((r) => r.length));
        const line = (r: string[]) =>
          `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
        out.push(
          [line(rows[0]!), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)]
            .map((l) => indent + l)
            .join('\n'),
        );
        break;
      }
      default:
        if (n.content?.length) out.push(...mdBlocks(n.content, o, indent));
    }
    out.push('');
  }
  // Leere Zeilen zwischen Blöcken, aber nicht doppelt
  return out.filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));
}

/** Callout und Toggle als Obsidian-Callout; Toggles sind einklappbar ("[!note]-") */
function obsidianBox(n: PmNode, o: ExportOptions, indent: string): string[] {
  let body = n.content ?? [];
  let head: string;
  if (n.type === 'details') {
    const summary = body.find((c) => c.type === 'detailsSummary');
    const level = Number(summary?.attrs?.level) || 0;
    head = `[!${level ? `h${level}` : 'note'}]- ${mdInline(summary?.content, o)}`;
    body = body.find((c) => c.type === 'detailsContent')?.content ?? [];
  } else {
    const icon = String(n.attrs?.icon ?? '');
    const type = calloutType(icon);
    // Ganz fette erste Zeile ist der Titel
    const first = body[0];
    const isTitle =
      first?.type === 'paragraph' &&
      !!first.content?.length &&
      first.content.every((c) => c.type === 'text' && c.marks?.some((m) => m.type === 'bold'));
    const title = isTitle
      ? mdInline(
          first.content!.map((c) => ({ ...c, marks: c.marks!.filter((m) => m.type !== 'bold') })),
          o,
        )
      : '';
    if (isTitle) body = body.slice(1);
    head = [`[!${type ?? 'note'}]`, type ? '' : icon, title].filter(Boolean).join(' ');
  }
  const text = mdBlocks(body, o)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return [head.replace(/\n/g, ' '), ...(text ? text.split('\n') : [])].map((l) =>
    `${indent}> ${l}`.trimEnd(),
  );
}

/** Seiteninhalt für einen Obsidian-Vault, ohne Überschrift (der Dateiname ist der Titel) */
export function pmToObsidian(content: PmNode[], o: ExportOptions): string {
  const body = pmBlocksToMarkdown(content, withTasks(content, o));
  return body ? `${body}\n` : '';
}

/** Blöcke als Markdown ohne Titelzeile. */
export function pmBlocksToMarkdown(content: PmNode[], o: ExportOptions = {}): string {
  return mdBlocks(content, o)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function pmToMarkdown(title: string, content: PmNode[], o: ExportOptions = {}): string {
  return `# ${title || 'Ohne Titel'}\n\n${pmBlocksToMarkdown(content, withTasks(content, o))}\n`;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Notion-Farben für den HTML-Export: [Textfarbe, Hintergrund]. */
const HTML_COLORS: Record<string, [string, string]> = {
  gray: ['#787774', '#f1f1ef'],
  brown: ['#9f6b53', '#f4eeee'],
  orange: ['#d9730d', '#fbecdd'],
  yellow: ['#cb912f', '#fbf3db'],
  green: ['#448361', '#edf3ec'],
  blue: ['#337ea9', '#e7f3f8'],
  purple: ['#9065b0', '#f6f3f9'],
  pink: ['#c14c8a', '#faf1f5'],
  red: ['#d44c47', '#fdebec'],
};

function htmlInline(nodes: PmNode[] | undefined, o: ExportOptions): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === 'hardBreak') return '<br>';
      if (n.type === 'mathInline')
        return `<code class="math">${esc(String(n.attrs?.latex ?? ''))}</code>`;
      if (n.type === 'mention') {
        const a = n.attrs ?? {};
        const ref =
          a.kind === 'page' && typeof a.targetId === 'string' ? o.pageLink?.(a.targetId) : null;
        return ref
          ? `<a href="${esc(ref.href)}">${esc(ref.title)}</a>`
          : `<span class="mention">@${esc(String(a.label ?? a.date ?? ''))}</span>`;
      }
      if (n.type !== 'text') return htmlInline(n.content, o);
      let t = esc(n.text ?? '');
      for (const m of n.marks ?? []) {
        if (m.type === 'bold') t = `<strong>${t}</strong>`;
        else if (m.type === 'italic') t = `<em>${t}</em>`;
        else if (m.type === 'strike') t = `<s>${t}</s>`;
        else if (m.type === 'underline') t = `<u>${t}</u>`;
        else if (m.type === 'code') t = `<code>${t}</code>`;
        else if (m.type === 'textColor' && HTML_COLORS[String(m.attrs?.color)])
          t = `<span style="color:${HTML_COLORS[String(m.attrs?.color)]![0]}">${t}</span>`;
        else if (m.type === 'backgroundColor' && HTML_COLORS[String(m.attrs?.color)])
          t = `<mark style="background:${HTML_COLORS[String(m.attrs?.color)]![1]}">${t}</mark>`;
        else if (m.type === 'link') {
          const href = String(m.attrs?.href ?? '');
          if (SAFE_URL.test(href)) t = `<a href="${esc(href)}">${t}</a>`;
        }
      }
      return t;
    })
    .join('');
}

function htmlBlocks(nodes: PmNode[], o: ExportOptions): string {
  return nodes
    .map((n) => {
      const a = n.attrs ?? {};
      const inner = () => htmlBlocks(n.content ?? [], o);
      switch (n.type) {
        case 'paragraph':
          return `<p>${htmlInline(n.content, o)}</p>`;
        case 'heading': {
          const l = Math.min(6, Math.max(1, Number(a.level) || 1)) + 1;
          return `<h${l}>${htmlInline(n.content, o)}</h${l}>`;
        }
        case 'bulletList':
          return `<ul>${inner()}</ul>`;
        case 'orderedList':
          return `<ol${Number(a.start) > 1 ? ` start="${Number(a.start)}"` : ''}>${inner()}</ol>`;
        case 'taskList':
          return `<ul class="tasks">${inner()}</ul>`;
        case 'listItem':
          return `<li>${inner()}</li>`;
        case 'taskItem':
          return `<li><input type="checkbox" disabled${a.checked ? ' checked' : ''}> ${inner()}</li>`;
        case 'blockquote':
          return `<blockquote>${inner()}</blockquote>`;
        case 'callout':
          return `<aside class="callout">${a.icon ? `<span>${esc(String(a.icon))}</span>` : ''}<div>${inner()}</div></aside>`;
        case 'codeBlock':
          return `<pre><code${a.language ? ` class="language-${esc(String(a.language))}"` : ''}>${esc(textOf(n))}</code></pre>`;
        case 'horizontalRule':
          return '<hr>';
        case 'details':
          return `<details open>${inner()}</details>`;
        case 'detailsSummary':
          return Number(a.level) >= 1 && Number(a.level) <= 3
            ? `<summary><h${Number(a.level)}>${htmlInline(n.content, o)}</h${Number(a.level)}></summary>`
            : `<summary>${htmlInline(n.content, o)}</summary>`;
        case 'detailsContent':
          return inner();
        case 'image': {
          const src = typeof a.src === 'string' ? (o.mediaSrc?.(a.src) ?? a.src) : '';
          return src
            ? `<figure><img src="${esc(src)}" alt="${esc(String(a.caption ?? ''))}">${a.caption ? `<figcaption>${esc(String(a.caption))}</figcaption>` : ''}</figure>`
            : '';
        }
        case 'video':
        case 'audio':
        case 'file':
        case 'pdf': {
          const src = typeof a.src === 'string' ? (o.mediaSrc?.(a.src) ?? a.src) : '';
          return src
            ? `<p><a href="${esc(src)}">${esc(String(a.caption || a.name || n.type))}</a></p>`
            : '';
        }
        case 'bookmark':
        case 'embed':
          return a.url && SAFE_URL.test(String(a.url))
            ? `<p><a href="${esc(String(a.url))}">${esc(String(a.title || a.url))}</a></p>`
            : '';
        case 'subpage':
        case 'pageLink':
        case 'database': {
          const target = n.type === 'database' ? a.databaseId : a.pageId;
          const ref = typeof target === 'string' ? o.pageLink?.(target) : null;
          return ref
            ? `<p class="page-link"><a href="${esc(ref.href)}">${esc(ref.title)}</a></p>`
            : '';
        }
        case 'mathBlock':
          return `<pre class="math">${esc(String(a.latex ?? ''))}</pre>`;
        case 'table':
          return `<table>${inner()}</table>`;
        case 'tableRow':
          return `<tr>${inner()}</tr>`;
        case 'tableHeader':
          return `<th>${inner()}</th>`;
        case 'tableCell':
          return `<td>${inner()}</td>`;
        case 'tabs':
          return `<div class="tabs">${inner()}</div>`;
        case 'tab':
          return `<section>${a.title ? `<h3>${esc(String(a.title))}</h3>` : ''}${inner()}</section>`;
        case 'countdown':
        case 'progress': {
          const { title, value } = widgetLine(n, o);
          const bar = a.mode === 'tasks' ? o.tasks : { done: percent(a.value), total: 100 };
          const strong = title ? `<strong>${esc(title)}</strong>` : '';
          return `<p class="${n.type}">${[strong, esc(value)].filter(Boolean).join(': ')}${
            n.type === 'progress' && bar?.total
              ? ` <progress value="${bar.done}" max="${bar.total}"></progress>`
              : ''
          }</p>`;
        }
        case 'quiz': {
          // Lösung zugeklappt, damit man die Frage auch in der Datei beantworten kann
          const rows = (type: string) =>
            (n.content ?? []).filter((c) => c.type === type && c.content?.length);
          const list = (items: PmNode[]) =>
            `<ul>${items.map((c) => `<li>${htmlInline(c.content, o)}</li>`).join('')}</ul>`;
          const right = rows('quizAnswer').filter((c) => c.attrs?.correct);
          const why = rows('quizExplanation').map((c) => `<p>${htmlInline(c.content, o)}</p>`);
          const solution = (right.length ? list(right) : '') + why.join('');
          return `<div class="quiz">${rows('quizQuestion')
            .map((c) => `<p><strong>${htmlInline(c.content, o)}</strong></p>`)
            .join('')}${list(rows('quizAnswer'))}${
            solution ? `<details><summary>Lösung</summary>${solution}</details>` : ''
          }</div>`;
        }
        case 'columnList':
          return `<div class="columns">${inner()}</div>`;
        case 'column':
          return `<div class="column">${inner()}</div>`;
        default:
          return n.content?.length ? inner() : '';
      }
    })
    .join('\n');
}

export function pmToHtml(title: string, content: PmNode[], o: ExportOptions = {}): string {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title || 'Ohne Titel')}</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#37352f}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:.3rem .5rem;min-width:4rem;text-align:left}td>p,th>p{margin:0}details>:not(summary){margin-left:1.5rem}blockquote,.callout{border-left:3px solid #ccc;margin:0;padding-left:1rem}.columns{display:flex;gap:1rem}.column{flex:1}ul.tasks{list-style:none;padding-left:0}ul.tasks li{display:flex;gap:.5rem;align-items:baseline}li>p{margin:0}.callout{display:flex;gap:.5rem;background:#f7f6f3;border-radius:4px;padding:.75rem 1rem;border-left:0}.callout p{margin:.25rem 0}.tabs,.quiz{border:1px solid #ddd;border-radius:6px;padding:0 1rem;margin:1rem 0}progress{vertical-align:middle;margin-left:.5rem}mark{color:inherit;border-radius:3px}code{background:#f6f5f4;border-radius:3px;padding:.1rem .3rem}pre code,code.math{background:none;padding:0}code.math{font-style:italic}pre{background:#f6f5f4;padding:.75rem;overflow:auto}</style>
</head>
<body>
<h1>${esc(title || 'Ohne Titel')}</h1>
${htmlBlocks(content, withTasks(content, o))}
</body>
</html>
`;
}
