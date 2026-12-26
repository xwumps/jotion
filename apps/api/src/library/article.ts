import type { ArticleBlock, ArticleRun } from '@jotion/shared';
import { decodeEntities } from '../content/og-parser';

/**
 * Lesemodus: zieht den Haupttext aus dem HTML einer Seite. Ergebnis sind einfache Blöcke mit Text
 * (ArticleBlock), nie HTML: Skripte, Attribute und unbekannte Elemente gibt es darin nicht.
 * Vorgehen wie bei bekannten Lesemodi: Absätze geben ihrem Elternelement Punkte, das Element mit
 * den meisten Punkten ist der Artikel. Läuft in einem Durchgang mit festen Grenzen.
 */

export interface El {
  tag: string;
  attrs: Record<string, string>;
  children: (El | string)[];
  parent: El | null;
  score: number;
}

const MAX_NODES = 60_000;
const MAX_DEPTH = 150;
const MAX_BLOCKS = 1500;
const MAX_CHARS = 300_000;
/** Darunter ist es eher eine Übersicht oder ein Hinweis als ein Artikel */
const MIN_CHARS = 250;

const set = (s: string) => new Set(s.split(' '));
const VOID = set('area base br col embed hr img input link meta param source track wbr');
/** Inhalt wird übersprungen, ohne ihn als HTML zu lesen */
const RAW = set('script style noscript template svg math iframe object textarea select title');
const BLOCK = set(
  'address article aside blockquote body dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr html li main nav ol p pre section table tbody td tfoot th thead tr ul',
);
const DROP = set('nav aside footer form button dialog menu input label');
/** Öffnet eines davon, endet das vorige offene derselben Gruppe */
const SIBLINGS: Record<string, Set<string>> = {
  li: set('li'),
  dt: set('dt dd'),
  dd: set('dt dd'),
  tr: set('tr td th'),
  td: set('td th'),
  th: set('td th'),
};
const LIMITS = set('ul ol table dl tbody thead tfoot');

const BAD =
  /comment|sidebar|related|recommend|share|sharing|social|newsletter|subscri|promo|advert|sponsor|cookie|consent|breadcrumb|pagination|pager|popup|modal|menu|navbar|toolbar|tooltip|footer|masthead|widget|teaser|\bads?\b|\bnav\b|author-?(box|bio)|screen-reader|sr-only|visually-hidden/i;
const GOOD = /article|content|\bbody\b|main|entry|post|story|text|prose/i;

export const isEl = (n: El | string): n is El => typeof n !== 'string';

/** Attribute eines Tags ab der Stelle nach dem Namen; liefert auch das Ende des Tags */
function readTag(html: string, from: number): { attrs: Record<string, string>; end: number } {
  const attrs: Record<string, string> = {};
  let i = from;
  const space = (c: string) =>
    c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f' || c === '/';
  for (;;) {
    while (i < html.length && space(html[i]!)) i++;
    if (i >= html.length) return { attrs, end: html.length };
    if (html[i] === '>') return { attrs, end: i + 1 };
    const start = i;
    while (i < html.length && html[i] !== '=' && html[i] !== '>' && !space(html[i]!)) i++;
    const name = html.slice(start, i).toLowerCase();
    while (i < html.length && /\s/.test(html[i]!)) i++;
    let value = '';
    if (html[i] === '=') {
      i++;
      while (i < html.length && /\s/.test(html[i]!)) i++;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        const stop = close < 0 ? html.length : close;
        value = html.slice(i + 1, stop);
        i = stop + 1;
      } else {
        const s = i;
        while (i < html.length && html[i] !== '>' && !/\s/.test(html[i]!)) i++;
        value = html.slice(s, i);
      }
    }
    if (name && !(name in attrs)) attrs[name] = decodeEntities(value);
  }
}

/** Kleiner, nachsichtiger HTML-Leser: genug für Text, Struktur und Bilder */
export function parseHtml(html: string): El {
  // Nur A bis Z: toLowerCase() ändert bei einzelnen Zeichen die Länge und damit alle Stellen
  const lower = html.replace(/[A-Z]+/g, (m) => m.toLowerCase());
  const make = (tag: string, attrs: Record<string, string>, parent: El | null): El => ({
    tag,
    attrs,
    children: [],
    parent,
    score: 0,
  });
  const root = make('#root', {}, null);
  let cur = root;
  let depth = 0;
  let nodes = 0;
  const text = (s: string) => s && cur.children.push(decodeEntities(s));
  const popTo = (el: El) => {
    while (cur !== el) {
      cur = cur.parent!;
      depth--;
    }
    if (cur.parent) {
      cur = cur.parent;
      depth--;
    }
  };
  const openOf = (tags: Set<string>, stop: Set<string>): El | null => {
    for (let e: El | null = cur; e?.parent; e = e.parent) {
      if (tags.has(e.tag)) return e;
      if (stop.has(e.tag)) return null;
    }
    return null;
  };
  const P = set('p');
  const none = new Set<string>();
  let i = 0;
  while (i < html.length && nodes < MAX_NODES) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      text(html.slice(i));
      break;
    }
    if (lt > i) text(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    const next = html[lt + 1] ?? '';
    if (next === '!' || next === '?') {
      const end = html.indexOf('>', lt);
      i = end < 0 ? html.length : end + 1;
      continue;
    }
    const closing = next === '/';
    let n = lt + (closing ? 2 : 1);
    const nameStart = n;
    while (n < html.length && /[a-z0-9:-]/i.test(html[n]!)) n++;
    const tag = lower.slice(nameStart, n);
    if (!/^[a-z]/.test(tag)) {
      // Ein einzelnes "<" im Text
      text('<');
      i = lt + 1;
      continue;
    }
    nodes++;
    if (closing) {
      const end = html.indexOf('>', n);
      i = end < 0 ? html.length : end + 1;
      const open = openOf(new Set([tag]), none);
      if (open) popTo(open);
      else if (tag === 'p') cur.children.push(make('br', {}, cur));
      continue;
    }
    const { attrs, end } = readTag(html, n);
    i = end;
    if (RAW.has(tag)) {
      const close = lower.indexOf(`</${tag}`, end);
      const gt = close < 0 ? -1 : html.indexOf('>', close);
      i = gt < 0 ? html.length : gt + 1;
      continue;
    }
    if (BLOCK.has(tag)) {
      const p = openOf(P, LIMITS);
      if (p) popTo(p);
    }
    const before = SIBLINGS[tag];
    if (before) {
      const open = openOf(before, LIMITS);
      if (open) popTo(open);
    }
    const el = make(tag, attrs, cur);
    cur.children.push(el);
    if (!VOID.has(tag) && depth < MAX_DEPTH) {
      cur = el;
      depth++;
    }
  }
  return root;
}

export function walk(el: El, fn: (e: El) => void) {
  fn(el);
  for (const c of el.children) if (isEl(c)) walk(c, fn);
}

const squash = (s: string) => s.replace(/\s+/g, ' ');

/** Menge an Text insgesamt und in Links */
function amount(el: El, inLink = false): { text: number; link: number; commas: number } {
  const sum = { text: 0, link: 0, commas: 0 };
  const link = inLink || el.tag === 'a';
  for (const c of el.children) {
    if (isEl(c)) {
      const s = amount(c, link);
      sum.text += s.text;
      sum.link += s.link;
      sum.commas += s.commas;
    } else {
      const t = squash(c).trim();
      sum.text += t.length;
      if (link) sum.link += t.length;
      sum.commas += t.split(/[,،、，]/).length - 1;
    }
  }
  return sum;
}
const linkShare = (el: El) => {
  const { text, link } = amount(el);
  return text ? link / text : 0;
};

function unwanted(el: El): boolean {
  if (DROP.has(el.tag)) return true;
  const a = el.attrs;
  if ('hidden' in a || a['aria-hidden'] === 'true') return true;
  if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.style ?? '')) return true;
  if (/^(navigation|complementary|banner|contentinfo|dialog|alert|search|menu)$/.test(a.role ?? ''))
    return true;
  if (['article', 'main', 'body', 'html', 'p', 'pre', 'a'].includes(el.tag)) return false;
  const name = `${a.class ?? ''} ${a.id ?? ''}`;
  return BAD.test(name) && !GOOD.test(name);
}

function prune(el: El) {
  el.children = el.children.filter((c) => {
    if (!isEl(c)) return true;
    if (unwanted(c)) return false;
    prune(c);
    return true;
  });
}

const hasBlock = (el: El): boolean =>
  el.children.some((c) => isEl(c) && (BLOCK.has(c.tag) || hasBlock(c)));

/** Element mit dem Artikel, null wenn kaum Fließtext da ist */
function findMain(root: El): El | null {
  const scored = new Set<El>();
  const give = (el: El | null, points: number) => {
    if (!el?.parent) return;
    if (!scored.has(el)) {
      scored.add(el);
      if (el.tag === 'article') el.score += 20;
      if (el.tag === 'main') el.score += 8;
      if (GOOD.test(`${el.attrs.class ?? ''} ${el.attrs.id ?? ''}`)) el.score += 10;
    }
    el.score += points;
  };
  walk(root, (el) => {
    if (!['p', 'pre', 'td', 'div', 'section', 'blockquote'].includes(el.tag)) return;
    if (el.tag !== 'p' && el.tag !== 'pre' && hasBlock(el)) return;
    const { text, link, commas } = amount(el);
    if (text < 25) return;
    const points = (1 + commas + Math.min(3, text / 100)) * (1 - link / text);
    give(el.parent, points);
    give(el.parent?.parent ?? null, points / 2);
    give(el.parent?.parent?.parent ?? null, points / 4);
  });
  let best: El | null = null;
  for (const el of scored) {
    el.score *= 1 - linkShare(el);
    if (!best || el.score > best.score) best = el;
  }
  if (!best) return null;
  // Verteilt sich der Text auf mehrere Abschnitte, gehört das Elternelement dazu
  for (let up = best.parent; up?.parent && up.tag !== 'body'; up = up.parent) {
    const others = up.children.filter(
      (c): c is El => isEl(c) && c !== best && c.score > Math.max(5, best!.score * 0.2),
    );
    if (others.length || up.tag === 'article') best = up;
  }
  return best;
}

export function webUrl(raw: string | undefined, base: string): string | null {
  if (!raw?.trim()) return null;
  try {
    const u = new URL(raw.trim(), base);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    return u.href.length <= 2048 ? u.href : null;
  } catch {
    return null;
  }
}

/** Bildadresse; nachgeladene Bilder stehen oft in data-src oder srcset */
function imageOf(el: El, base: string): string | null {
  const a = el.attrs;
  if (Number(a.width || 999) < 80 || Number(a.height || 999) < 60) return null;
  const set = (a.srcset ?? a['data-srcset'])
    ?.split(/,\s+/)
    .map((x) => x.trim().split(/\s+/))
    .map(([url, size]) => ({ url, size: Number.parseFloat(size ?? '1') || 1 }))
    .filter((x) => x.url && !x.url.startsWith('data:'))
    .sort((x, y) => x.size - y.size);
  // Nicht unbedingt das größte: für die Spaltenbreite reichen rund 1200 Pixel
  const fromSet = set?.find((x) => x.size >= 1200)?.url ?? set?.at(-1)?.url;
  for (const src of [a['data-src'], a['data-original'], fromSet, a.src])
    if (src && !src.startsWith('data:')) return webUrl(src, base);
  return null;
}

type Kind = 'p' | 'h2' | 'h3' | 'quote' | 'li' | 'code';

/** Postgres lehnt NUL und halbe Ersatzzeichen in JSON ab, Steuerzeichen braucht niemand */
export const cleanText = (s: string) =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|\p{Cs}/gu, '');

function toBlocks(main: El, base: string, title: string): ArticleBlock[] {
  const out: ArticleBlock[] = [];
  const images = new Set<string>();
  let runs: ArticleRun[] = [];
  let kind: Kind = 'p';
  let num: number | undefined;
  let chars = 0;
  const same = (s: string) =>
    squash(s)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '');

  const flush = () => {
    const pre = kind === 'code';
    const list = runs;
    runs = [];
    if (!list.length || out.length >= MAX_BLOCKS || chars >= MAX_CHARS) return;
    // Leerraum über die Grenzen der Textstücke hinweg zusammenziehen, Ränder abschneiden
    const merged: ArticleRun[] = [];
    let last = pre ? '' : ' ';
    for (const r of list) {
      let s = cleanText(r.s);
      if (!pre) {
        s = s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n');
        if (/\s$/.test(last)) s = s.replace(/^\s+/, '');
      }
      if (!s) continue;
      last = s;
      const prev = merged.at(-1);
      if (prev && prev.a === r.a && prev.b === r.b && prev.i === r.i && prev.c === r.c) prev.s += s;
      else merged.push({ ...r, s });
    }
    const tail = merged.at(-1);
    if (tail) tail.s = tail.s.trimEnd();
    if (tail && !tail.s) merged.pop();
    const text = merged.map((r) => r.s).join('');
    if (!text.trim()) return;
    // Der Titel steht schon über dem Artikel
    if ((kind === 'h2' || kind === 'h3') && same(text) === same(title)) return;
    chars += text.length;
    out.push(
      kind === 'li' && num !== undefined ? { k: 'li', r: merged, n: num } : { k: kind, r: merged },
    );
    // Zweiter Absatz im selben Listenpunkt: keine weitere Nummer
    num = undefined;
  };

  /** Block mit eigener Art; darin verschachtelte Blöcke behalten Zitat und Liste */
  const inside = (k: Kind, el: El, mark: Omit<ArticleRun, 's'>) => {
    flush();
    const old = kind;
    kind = k;
    for (const c of el.children) visit(c, mark);
    flush();
    kind = old;
  };

  const visit = (n: El | string, mark: Omit<ArticleRun, 's'>) => {
    if (!isEl(n)) {
      runs.push({ s: kind === 'code' ? n : squash(n), ...mark });
      return;
    }
    switch (n.tag) {
      case 'br': {
        const last = runs.at(-1);
        // Zwei Umbrüche trennen Absätze
        if (kind !== 'code' && last?.s === '\n') {
          runs.pop();
          flush();
        } else runs.push({ s: '\n' });
        return;
      }
      case 'h1':
      case 'h2':
        return inside('h2', n, {});
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        return inside('h3', n, {});
      case 'pre':
        return inside('code', n, {});
      case 'blockquote':
        return inside('quote', n, mark);
      case 'ul':
      case 'ol': {
        flush();
        // Reine Linklisten sind fast immer "Mehr zum Thema"
        if (linkShare(n) > 0.7) return;
        let count = Number.parseInt(n.attrs.start ?? '1', 10) || 1;
        for (const c of n.children) {
          if (!isEl(c)) continue;
          num = n.tag === 'ol' && c.tag === 'li' ? count++ : undefined;
          inside('li', c, mark);
        }
        num = undefined;
        return;
      }
      case 'tr': {
        flush();
        n.children.filter(isEl).forEach((c, i) => {
          if (i) runs.push({ s: ' | ' });
          for (const x of c.children) visitInline(x, mark);
        });
        return flush();
      }
      case 'img': {
        const src = imageOf(n, base);
        if (!src || images.has(src) || out.length >= MAX_BLOCKS) return;
        images.add(src);
        // Ein Bild mitten im Absatz teilt ihn
        flush();
        out.push({ k: 'img', src, alt: cleanText(squash(n.attrs.alt ?? '').trim()).slice(0, 300) });
        return;
      }
    }
    if (BLOCK.has(n.tag)) return inside(kind, n, mark);
    visitInline(n, mark);
  };

  const visitInline = (n: El | string, mark: Omit<ArticleRun, 's'>) => {
    if (!isEl(n)) return visit(n, mark);
    const m = { ...mark };
    if (n.tag === 'b' || n.tag === 'strong') m.b = true;
    if (n.tag === 'i' || n.tag === 'em' || n.tag === 'cite') m.i = true;
    if ((n.tag === 'code' || n.tag === 'kbd' || n.tag === 'samp') && kind !== 'code') m.c = true;
    if (n.tag === 'a') {
      const href = n.attrs.href?.startsWith('#') ? null : webUrl(n.attrs.href, base);
      if (href) m.a = href;
    }
    for (const c of n.children) visit(c, m);
  };

  visit(main, {});
  flush();
  // Überschriften ohne Text danach (oft von entfernten Kästen)
  while (out.length && (out.at(-1)!.k === 'h2' || out.at(-1)!.k === 'h3')) out.pop();
  return out;
}

export interface Article {
  blocks: ArticleBlock[];
  words: number;
  author: string | null;
}

/** Artikel aus dem HTML, null wenn die Seite keinen erkennbaren Haupttext hat */
export function extractArticle(html: string, url: string, title: string): Article | null {
  const root = parseHtml(html);
  let author: string | null = null;
  walk(root, (el) => {
    if (author || el.tag !== 'meta') return;
    if (!/^(author|article:author|parsely-author)$/i.test(el.attrs.name ?? el.attrs.property ?? ''))
      return;
    const value = cleanText(squash(el.attrs.content ?? '').trim());
    if (value && !/^https?:/i.test(value)) author = value.slice(0, 200);
  });
  prune(root);
  const main = findMain(root);
  if (!main) return null;
  const blocks = toBlocks(main, url, title);
  let chars = 0;
  let words = 0;
  for (const b of blocks) {
    if (b.k === 'img') continue;
    const text = b.r.map((r) => r.s).join('');
    chars += text.length;
    words += text.split(/\s+/).filter(Boolean).length;
  }
  return chars >= MIN_CHARS ? { blocks, words, author } : null;
}
