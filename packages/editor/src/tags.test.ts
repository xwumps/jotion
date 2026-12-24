import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { appendPmContent, projectDoc, type PmNode } from './projection';
import { findTags } from './tags';

const labels = (t: string) => findTags(t).map((x) => x.label);

describe('Tags', () => {
  it('erkennt Tags mit Umlauten, Ebenen und Satzzeichen dahinter', () => {
    expect(labels('#Prüfung und #schule/mathe, (#to-do) "#a_b". #x/')).toEqual([
      'Prüfung',
      'schule/mathe',
      'to-do',
      'a_b',
      'x',
    ]);
    const text = 'ab #tag!';
    const [t] = findTags(text);
    expect(text.slice(t!.from, t!.to)).toBe('#tag');
  });

  it('keine Tags: Überschrift, Zahlen, Farben, Anker, mitten im Wort', () => {
    for (const t of [
      '# Titel',
      '## x',
      'Platz #1',
      '#2024-12',
      '#fff #A1B2C3 #a1b2c3ff',
      'https://example.com/#anker',
      'C#dur',
      '##doppelt',
      '#',
    ])
      expect(labels(t), t).toEqual([]);
  });

  it('Projektion: je Tag die erste Fundstelle, ohne Code, Codeblock und Links', () => {
    const doc = new Y.Doc();
    const text = (t: string, ...marks: string[]): PmNode => ({
      type: 'text',
      text: t,
      ...(marks.length
        ? { marks: marks.map((type) => ({ type, attrs: type === 'link' ? { href: '/x' } : {} })) }
        : {}),
    });
    const p = (id: string, ...content: PmNode[]): PmNode => ({
      type: 'paragraph',
      attrs: { id },
      content,
    });
    appendPmContent(
      doc,
      [
        p('a', text('#Mathe und #teil'), text('fett', 'bold')),
        p('b', text('#mathe '), text('#code', 'code'), text(' '), text('#link', 'link')),
        { type: 'codeBlock', attrs: { id: 'c' }, content: [text('#include')] },
        { type: 'blockquote', attrs: { id: 'd' }, content: [p('e', text('#innen'))] },
      ],
      () => 'neu',
    );
    expect(projectDoc(doc).tags).toEqual([
      { label: 'Mathe', blockId: 'a' },
      { label: 'teilfett', blockId: 'a' },
      { label: 'innen', blockId: 'e' },
    ]);
  });
});
