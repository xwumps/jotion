import { getSchema } from '@tiptap/core';
import { Node as PMNode } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { jotionExtensions } from './extensions';
import { markdownToPm } from './markdown';
import { appendBlocks, docToMarkdown, MarkdownEditError, replaceMarkdown } from './markdown-edit';
import { appendPmContent, docToJson, projectDoc, type PmNode } from './projection';

const schema = getSchema(jotionExtensions({ collaborative: true }));
const PAGE = '11111111-1111-4111-8111-111111111111';
let n = 0;
const newId = () => `b${++n}`;
const o = {
  newId,
  parse: (md: string) => markdownToPm(md).content,
  pageLink: (id: string) => ({ title: 'Seite', href: `/w/x/p/${id}` }),
};

const make = (content: string | PmNode[]) => {
  const doc = new Y.Doc();
  appendPmContent(
    doc,
    typeof content === 'string' ? markdownToPm(content).content : content,
    newId,
  );
  return doc;
};
const check = (doc: Y.Doc) => PMNode.fromJSON(schema, docToJson(doc)).check();
const ids = (doc: Y.Doc) => projectDoc(doc).blocks.map((b) => b.id);
const replace = (doc: Y.Doc, a: string, b: string) => {
  replaceMarkdown(doc, a, b, o);
  // Eine ganz leere Seite füllt der Editor selbst mit einem Absatz
  if (doc.getXmlFragment('default').length) check(doc);
  return docToMarkdown(doc, o);
};
const text = (t: string, marks?: PmNode['marks']): PmNode => ({
  type: 'text',
  text: t,
  ...(marks ? { marks } : {}),
});

const MD = `## Plan

Treffen am **Montag** um acht.

- Milch
- Brot
  - Vollkorn
- Käse

- [ ] Anrufen

> Zitat

\`\`\`ts
const a = 1;
\`\`\`

| Tag | Ort |
| --- | --- |
| Sa | Köln |`;

describe('Markdown einer Seite ändern', () => {
  it('ungewöhnliches Markdown ergibt gültige Blöcke', () => {
    for (const md of [
      '- ```js\n  x\n  ```',
      '- > Zitat',
      '- # Titel',
      '1. | a | b |\n   | --- | --- |\n   | 1 | 2 |',
      '**`fett`** und [`code`](https://example.com)',
      '- \n- a',
      '- [ ] \n- [x] b',
      '#### Tief',
      '<details><summary>A</summary>\n\n- x\n\n</details>',
      '***a** b*',
      '~~**x**~~',
    ])
      expect(() => check(make(md)), md).not.toThrow();
  });

  it('ersetzt nur das betroffene Stück, andere Blöcke behalten ihre ID', () => {
    const doc = make(MD);
    const before = ids(doc);
    expect(docToMarkdown(doc, o)).toBe(MD);
    expect(replace(doc, 'um acht', 'um **neun** Uhr')).toContain('am **Montag** um **neun** Uhr.');
    expect(replace(doc, '- Brot', '- Brötchen')).toContain('- Brötchen\n  - Vollkorn');
    expect(replace(doc, '- [ ] Anrufen', '- [x] Anrufen')).toContain('- [x] Anrufen');
    expect(replace(doc, '## Plan', '### Planung')).toContain('### Planung');
    expect(replace(doc, 'const a = 1;', 'const a = 2;\nlet b_c = `x`;')).toContain(
      'let b_c = `x`;',
    );
    expect(replace(doc, 'Köln |', 'Bonn |')).toContain('| Sa | Bonn |');
    expect(ids(doc)).toEqual(before);
    // Einfügen und Löschen in einer Liste
    expect(replace(doc, '- Käse', '- Eier\n- Käse')).toContain('- Vollkorn\n- Eier\n- Käse');
    expect(replace(doc, '- Milch\n', '')).not.toContain('Milch');
    expect(replace(doc, '> Zitat\n\n', '')).not.toContain('Zitat');
    expect(ids(doc).filter((id) => before.includes(id)).length).toBe(before.length - 4);
  });

  it('fehlende, mehrdeutige und maskierte Texte', () => {
    const doc = make('eins snake\\_case\n\nzwei\n\nzwei');
    expect(() => replace(doc, 'drei', 'x')).toThrow(MarkdownEditError);
    expect(() => replace(doc, 'zwei', 'x')).toThrow('2-mal');
    expect(replace(doc, 'snake_case', 'camelCase')).toBe('eins camelCase\n\nzwei\n\nzwei');
    expect(replace(doc, 'zwei\n\nzwei', 'drei')).toBe('eins camelCase\n\ndrei');
    expect(replace(doc, 'eins camelCase\n\ndrei', '')).toBe('');
  });

  it('Farben, Erwähnungen und besondere Blöcke bleiben', () => {
    const color = [{ type: 'textColor', attrs: { color: 'red' } }];
    const user = { type: 'mention', attrs: { kind: 'user', targetId: PAGE, label: 'Alex' } };
    const doc = make([
      {
        type: 'paragraph',
        attrs: { blockColor: 'blue' },
        content: [text('Rot', color), text(' fragt '), user, text(' nach Rat')],
      },
      { type: 'subpage', attrs: { pageId: PAGE } },
      {
        type: 'columnList',
        content: [
          { type: 'column', content: [{ type: 'paragraph', content: [text('links')] }] },
          { type: 'column', content: [{ type: 'paragraph', content: [text('rechts')] }] },
        ],
      },
      { type: 'callout', attrs: { icon: '💡' }, content: [{ type: 'paragraph' }] },
    ]);
    expect(replace(doc, 'nach Rat', 'nach **Hilfe**')).toContain('Rot fragt @Alex nach **Hilfe**');
    replace(doc, 'Rot fragt @Alex', 'Rot bittet @Alex');
    const p = docToJson(doc).content![0]!;
    expect(p.attrs?.blockColor).toBe('blue');
    expect(p.content![0]).toEqual(text('Rot', color));
    expect(p.content!.some((c) => c.type === 'mention')).toBe(true);
    // Unterseite daneben bleibt ein Unterseiten-Block
    replace(doc, `**Hilfe**\n\n[Seite](/w/x/p/${PAGE})`, `Hilfe\n\n[Seite](/w/x/p/${PAGE})\n\nneu`);
    expect(docToJson(doc).content!.map((c) => c.type)).toEqual([
      'paragraph',
      'subpage',
      'paragraph',
      'columnList',
      'callout',
    ]);
    expect(replace(doc, 'links', '- links\n- mehr')).toContain('- links\n- mehr\n\nrechts');
    const state = docToMarkdown(doc, o);
    expect(() => replace(doc, '- mehr\n\nrechts', 'x')).toThrow('Spalten');
    expect(() => replace(doc, `[Seite](/w/x`, `Meine [Seite](/w/x`)).toThrow(MarkdownEditError);
    expect(docToMarkdown(doc, o)).toBe(state);
  });

  it('Elemente mitten im Text einfügen', () => {
    const doc = make('Formel hier **fett** Ende');
    expect(replace(doc, 'hier', 'hier $x^2$')).toBe('Formel hier $x^2$ **fett** Ende');
    expect(replace(doc, '$x^2$ ', '')).toBe('Formel hier **fett** Ende');
  });

  it('Anhängen setzt Listen fort und lässt den leeren Absatz am Ende stehen', () => {
    const doc = make([...markdownToPm('- a').content, { type: 'paragraph' }]);
    appendBlocks(doc, markdownToPm('- b\n\nText').content, newId);
    check(doc);
    // Der neue Absatz steht vor dem leeren
    expect(docToMarkdown(doc, o)).toBe('- a\n- b\n\nText');
    expect(docToJson(doc).content!.at(-1)!.content).toBeUndefined();
  });

  it('gleichzeitige Eingaben im selben Absatz gehen nicht verloren', () => {
    const a = make('Der Zug fährt um acht.\n\n- eins\n- zwei');
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const first = b.getXmlFragment('default').get(0) as Y.XmlElement;
    (first.get(0) as Y.XmlText).insert(0, 'Achtung! ');
    replaceMarkdown(a, 'um acht', 'um **neun**', o);
    replaceMarkdown(a, '- zwei', '- zwei\n- drei', o);
    replaceMarkdown(b, '- eins', '- eins und', o);
    const [ua, ub] = [Y.encodeStateAsUpdate(a), Y.encodeStateAsUpdate(b)];
    Y.applyUpdate(a, ub);
    Y.applyUpdate(b, ua);
    expect(docToMarkdown(a, o)).toBe(
      'Achtung! Der Zug fährt um **neun**.\n\n- eins und\n- zwei\n- drei',
    );
    expect(docToMarkdown(b, o)).toBe(docToMarkdown(a, o));
    check(a);
  });
});
