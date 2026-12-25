import { describe, expect, it } from 'vitest';
import {
  markdownToPm,
  pmToObsidian,
  splitFrontmatter,
  writeFrontmatter,
  type ExportOptions,
  type WikiLink,
} from './markdown';
import type { PmNode } from './projection';

const WS = '00000000-0000-4000-8000-000000000001';
const PAGES: Record<string, string> = {
  Mathe: '00000000-0000-4000-8000-00000000000a',
  Physik: '00000000-0000-4000-8000-00000000000b',
};
const wiki = (l: WikiLink): PmNode | null => {
  if (/\.png$/.test(l.target))
    return { type: 'image', attrs: { src: `/api/files/${l.target}`, caption: l.alias ?? '' } };
  const id = PAGES[l.target];
  if (!id) return null;
  if (!l.alias && !l.anchor) return { type: 'mention', attrs: { kind: 'page', targetId: id } };
  return {
    type: 'text',
    text: l.alias ?? l.target,
    marks: [{ type: 'link', attrs: { href: `/w/${WS}/p/${id}${l.anchor ? '#kopf' : ''}` } }],
  };
};
const read = (md: string) => markdownToPm(md, { obsidian: { wiki } }).content;
const nameOf = (id: string) => Object.keys(PAGES).find((k) => PAGES[k] === id);
const out: ExportOptions = {
  obsidian: {
    page: (id, l) => {
      const n = nameOf(id);
      return n
        ? `${l.embed ? '!' : ''}[[${n}${l.blockId ? '#Kopf' : ''}${l.alias ? `|${l.alias}` : ''}]]`
        : null;
    },
    media: (src, m) =>
      src.startsWith('/api/files/') ? `![[${src.slice(11)}${m.label ? `|${m.label}` : ''}]]` : null,
  },
};
const write = (nodes: PmNode[]) => pmToObsidian(nodes, out);

describe('Obsidian lesen', () => {
  it('Wikilinks: Seite, Text, Abschnitt; Unbekanntes und Code bleiben Text', () => {
    const [p] = read(
      'Siehe [[Mathe]], [[Physik|die **Kraft**]] und [[Mathe#Kopf]], [[Fehlt]], `[[Mathe]]`',
    );
    expect(p!.content!.map((c) => c.type)).toEqual([
      'text',
      'mention',
      'text',
      'text',
      'text',
      'text',
      'text',
      'text',
    ]);
    expect(p!.content![3]!.marks![0]!.attrs!.href).toContain(PAGES.Physik);
    expect(p!.content![5]).toMatchObject({ text: 'Mathe' });
    expect(p!.content![6]!.text).toBe(', [[Fehlt]], ');
    expect(p!.content![7]!.marks).toEqual([{ type: 'code' }]);
  });

  it('Bilder zwischen Textzeilen werden Blöcke, auch in Listen und Tabellen', () => {
    expect(read('Vorher\n![[a.png|Skizze]]\nNachher').map((n) => n.type)).toEqual([
      'paragraph',
      'image',
      'paragraph',
    ]);
    expect(read('- ![[a.png]]')[0]!.content![0]!.content!.map((n) => n.type)).toEqual([
      'paragraph',
      'image',
    ]);
    const table = read('| A |\n|---|\n| [[Physik\\|Kraft]] ![[a.png]] |')[0]!;
    const cell = table.content![1]!.content![0]!.content![0]!;
    expect(cell.content![0]).toMatchObject({ text: 'Kraft' });
    expect(cell.content!.every((n) => n.type === 'text')).toBe(true);
  });

  it('Callouts, einklappbar als Toggle, mit Verschachtelung', () => {
    const [c] = read('> [!warning] Achtung\n> Erste Zeile\n> - Punkt');
    expect(c).toMatchObject({ type: 'callout', attrs: { icon: '⚠️' } });
    expect(c!.content!.map((n) => n.type)).toEqual(['paragraph', 'paragraph', 'bulletList']);
    expect(c!.content![0]!.content![0]).toMatchObject({
      text: 'Achtung',
      marks: [{ type: 'bold' }],
    });
    const [d] = read('> [!faq]- Warum?\n> Darum');
    expect(d!.type).toBe('details');
    expect(d!.content![0]!.content![0]!.text).toBe('❓ Warum?');
    expect(read('> [!note]\n> > [!tip] Innen')[0]!.content![0]!.type).toBe('callout');
    expect(read('> Nur ein Zitat')[0]!.type).toBe('blockquote');
  });

  it('Hervorhebung, einfache Umbrüche und Block-Kennungen', () => {
    const [p] = read('Das ist ==wichtig== a == b\nzweite Zeile ^abc1');
    expect(p!.content!.map((c) => c.text ?? c.type)).toEqual([
      'Das ist ',
      'wichtig',
      ' a == b',
      'hardBreak',
      'zweite Zeile',
    ]);
    expect(p!.attrs).toEqual({ blockRef: 'abc1' });
    const list = read('- a\n- b\n\n^liste');
    expect(list).toHaveLength(1);
    expect(list[0]!.attrs).toEqual({ blockRef: 'liste' });
  });

  it('Frontmatter: Listen, Anführungszeichen, Mehrzeiliges; Verschachteltes bleibt roh', () => {
    const f = splitFrontmatter(
      '---\ntags: [schule, "mathe/algebra"]\naliases:\n  - Eins\n- Zwei\nfach: \'Kunst\'\'s\' # Notiz\nleer:\ntext: |\n  a\n  b\nlink: "[[Mathe]]"\nzeit: 12:30\n---\n# Los',
    )!;
    expect(f.entries).toEqual([
      ['tags', ['schule', 'mathe/algebra']],
      ['aliases', ['Eins', 'Zwei']],
      ['fach', "Kunst's"],
      ['leer', ''],
      ['text', 'a\nb'],
      ['link', '[[Mathe]]'],
      ['zeit', '12:30'],
    ]);
    expect(f.body).toBe('# Los');
    expect(splitFrontmatter('---\na:\n  b: 1\n---\n')!.entries).toBeNull();
    expect(splitFrontmatter('Text\n---\na: 1\n---')).toBeNull();
    expect(splitFrontmatter('---\n---\nx')!.body).toBe('x');
    const entries: Parameters<typeof writeFrontmatter>[0] = [
      ['Fällig: am', '2026-12-24'],
      ['Anzahl', 3],
      ['fertig', true],
      ['wort', 'true'],
      ['Links', ['[[Mathe]]', 'a "b"']],
    ];
    expect(splitFrontmatter(writeFrontmatter(entries))!.entries).toEqual([
      ['Fällig: am', '2026-12-24'],
      ['Anzahl', '3'],
      ['fertig', 'true'],
      ['wort', 'true'],
      ['Links', ['[[Mathe]]', 'a "b"']],
    ]);
  });
});

describe('Obsidian schreiben', () => {
  it('Rundreise erhält Struktur und Verweise', () => {
    const md = [
      'Siehe [[Mathe]], [[Physik|Kraft]] und [[Mathe#Kopf|oben]] #schule/mathe [[Fehlt]]',
      '## Kopf',
      '==gelb== und **fett** und snake_case',
      '> [!warning] Achtung\n> Text\n>\n> - a\n> - b',
      '> [!note] 🔥 Eigenes Symbol\n> Text',
      '> [!h2]- Auf und zu\n> Innen',
      '![[a.png|Skizze]]',
      '| A | B |\n| --- | --- |\n| [[Physik\\|Kraft]] | x |',
      '- [x] fertig\n- [ ] offen',
    ].join('\n\n');
    const nodes = read(md);
    const text = write(nodes);
    expect(read(text)).toEqual(nodes);
    for (const part of [
      '[[Physik|Kraft]]',
      '#schule/mathe [[Fehlt]]',
      '==gelb==',
      'snake_case',
      '> [!warning] Achtung',
      '![[a.png|Skizze]]',
      '[[Physik\\|Kraft]]',
    ])
      expect(text).toContain(part);
  });

  it('Text, der nach Markdown aussieht, bleibt Text', () => {
    const lines = [
      '# kein Titel',
      '- kein Punkt',
      '1. keine Liste',
      '> kein Zitat',
      '---',
      'a *b* `c` $d$ ==e== [x](y) <b> _k_ | z',
      'Ende ~~da~~ \\ weg',
    ];
    const nodes = lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] }));
    expect(read(write(nodes))).toEqual(nodes);
  });

  it('Marks grenzen nicht an Leerzeichen', () => {
    const n = [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'fett ', marks: [{ type: 'bold' }] },
          { type: 'text', text: 'normal' },
        ],
      },
    ];
    expect(write(n)).toBe('**fett** normal\n');
  });
});
