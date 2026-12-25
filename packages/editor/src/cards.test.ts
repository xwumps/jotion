import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { cardToPm, extractCards } from './cards';
import { appendPmContent, docToJson, type PMJson, type PmNode } from './projection';

const p = (id: string, ...content: PMJson[]): PMJson => ({
  type: 'paragraph',
  attrs: { id },
  content,
});
const text = (t: string, mark?: string): PMJson => ({
  type: 'text',
  text: t,
  ...(mark ? { marks: [{ type: mark }] } : {}),
});
const toggle = (id: string, title: string, ...content: PMJson[]): PMJson => ({
  type: 'details',
  attrs: { id },
  content: [
    { type: 'detailsSummary', content: title ? [text(title)] : [] },
    { type: 'detailsContent', content },
  ],
});
const cards = (...content: PMJson[]) => extractCards({ type: 'doc', content });
const plain = (nodes: PMJson[]): string =>
  nodes.map((n) => n.text ?? plain(n.content ?? [])).join('');

describe('extractCards', () => {
  it('liest "Frage :: Antwort" und behält Formatierung und Formeln', () => {
    const math: PMJson = { type: 'mathInline', attrs: { latex: 'a^2' } };
    const [c] = cards(p('a', text('Satz des '), text('Pythagoras', 'bold'), text(' :: '), math));
    expect(c).toMatchObject({ blockId: 'a', reverse: false });
    expect(c!.front[0]!.content).toEqual([text('Satz des '), text('Pythagoras', 'bold')]);
    expect(c!.back[0]!.content).toEqual([math]);
  });

  it('":::" ergibt zwei Karten, die Rückrichtung ist gekennzeichnet', () => {
    const res = cards(p('a', text('house ::: Haus')));
    expect(res.map((c) => [plain(c.front), plain(c.back), c.reverse])).toEqual([
      ['house', 'Haus', false],
      ['Haus', 'house', true],
    ]);
  });

  it('ignoriert "::" ohne Leerzeichen, in Code und ohne Antwort', () => {
    expect(cards(p('a', text('std::vector ist toll')))).toEqual([]);
    expect(cards(p('a', text('a :: b', 'code')))).toEqual([]);
    expect(cards(p('a', text('Frage :: ')))).toEqual([]);
    expect(cards({ type: 'codeBlock', attrs: { id: 'c' }, content: [text('a :: b')] })).toEqual([]);
  });

  it('findet Zeilen in Listen und Spalten', () => {
    const list: PMJson = {
      type: 'bulletList',
      attrs: { id: 'l' },
      content: [
        { type: 'listItem', attrs: { id: 'i' }, content: [p('x', text('eins :: 1 :: rest'))] },
      ],
    };
    const [c] = cards(list);
    expect([c!.blockId, plain(c!.back)]).toEqual(['x', '1 :: rest']);
  });

  it('Toggle ist eine Karte, ein Toggle mit Karten darin ein Abschnitt', () => {
    const image: PMJson = { type: 'image', attrs: { id: 'img', src: '/x' } };
    const res = cards(
      toggle('t1', 'Was zeigt das Bild?', image),
      toggle('t2', 'Kapitel 1', p('l', text('a :: b')), toggle('t3', 'innen', p('q', text('x')))),
      toggle('t4', 'Ohne Antwort', p('e')),
      toggle('t5', '', p('f', text('Ohne Frage'))),
    );
    expect(res.map((c) => c.blockId)).toEqual(['t1', 'l', 't3']);
    expect(res[0]!.back).toEqual([image]);
  });
});

describe('cardToPm', () => {
  const roundtrip = (n: PmNode) => {
    const doc = new Y.Doc();
    let i = 0;
    appendPmContent(doc, [n], () => `id-${++i}`);
    return extractCards(docToJson(doc)).map((c) => [plain(c.front), plain(c.back), c.reverse]);
  };
  it('jede Form wird wieder als Karte gelesen', () => {
    expect(roundtrip(cardToPm({ front: 'Frage', back: 'eins\nzwei' }))).toEqual([
      ['Frage', 'einszwei', false],
    ]);
    expect(cardToPm({ front: 'a', back: 'b', line: true }).type).toBe('paragraph');
    expect(roundtrip(cardToPm({ front: 'a', back: 'b', line: true }))).toEqual([['a', 'b', false]]);
    expect(roundtrip(cardToPm({ front: 'a', back: 'b\nc', reverse: true }))).toEqual([
      ['a', 'b c', false],
      ['b c', 'a', true],
    ]);
    // Frage enthält selbst den Trenner: dann als Toggle
    expect(roundtrip(cardToPm({ front: 'Was heißt a :: b?', back: 'c', line: true }))).toEqual([
      ['Was heißt a :: b?', 'c', false],
    ]);
  });
});
