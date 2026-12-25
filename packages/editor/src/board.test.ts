import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  boardElements,
  boardToPm,
  putElements,
  readElement,
  replaceBoard,
  type BoardElement,
} from './board';
import { projectDoc, remapDocIds } from './projection';

const PAGE = '11111111-1111-4111-8111-111111111111';
const COPY = '22222222-2222-4222-8222-222222222222';
const FILE = '33333333-3333-4333-8333-333333333333';
const el = (id: string, raw: Record<string, unknown>): BoardElement => {
  const e = readElement(id, raw);
  if (!e) throw new Error(`ungültig: ${id}`);
  return e;
};
const board = () => {
  const doc = new Y.Doc();
  putElements(doc, [
    el('n1', { type: 'note', x: 20, y: 40, w: 100, h: 100, z: 2, text: 'Fotosynthese #bio' }),
    el('f1', { type: 'frame', w: 400, h: 300, z: 9, text: 'Zellen' }),
    el('p1', { type: 'page', x: 900, w: 200, h: 60, pageId: PAGE }),
    el('i1', { type: 'image', x: 900, y: 200, w: 10, h: 10, src: `/api/files/${FILE}` }),
    el('l1', { type: 'line', x2: 10, y2: 10, from: 'n1', to: 'p1' }),
  ]);
  return doc;
};

describe('Whiteboard im Yjs-Dokument', () => {
  it('weist Unbrauchbares ab und begrenzt Werte', () => {
    expect(readElement('x', { type: 'script' })).toBeNull();
    expect(readElement('a b', { type: 'note' })).toBeNull();
    expect(readElement('x', { type: 'image', src: 'https://example.com/a.png' })).toBeNull();
    expect(readElement('x', { type: 'page', pageId: 'nein' })).toBeNull();
    expect(readElement('x', { type: 'pen', pts: [1] })).toBeNull();
    expect(
      readElement('x', { type: 'note', x: Infinity, y: 9e9, color: 'url(x)', text: 5 }),
    ).toMatchObject({ x: 0, y: 1_000_000, color: 'default', text: '' });
  });

  it('liest von unten nach oben, Rahmen zuerst', () => {
    expect(boardElements(board()).map((e) => e.id)).toEqual(['f1', 'i1', 'l1', 'p1', 'n1']);
  });

  it('macht Texte durchsuchbar und zählt Karten, Bilder und Tags', () => {
    const p = projectDoc(board());
    expect(p.text).toContain('Fotosynthese');
    expect(p.blocks.find((b) => b.id === 'n1')?.type).toBe('board_note');
    expect(p.references).toEqual(
      expect.arrayContaining([
        { blockId: 'p1', targetType: 'page', targetId: PAGE },
        { blockId: 'i1', targetType: 'file', targetId: FILE },
      ]),
    );
    expect(p.tags).toEqual([{ label: 'bio', blockId: 'n1' }]);
  });

  it('setzt Seitenkarten beim Kopieren um', () => {
    const doc = board();
    remapDocIds(doc, new Map([[PAGE, COPY]]));
    expect(boardElements(doc).find((e) => e.id === 'p1')?.pageId).toBe(COPY);
  });

  it('stellt einen früheren Stand wieder her', () => {
    const old = board();
    const doc = board();
    putElements(doc, [
      el('neu', { type: 'text', text: 'später' }),
      el('n1', { type: 'note', text: 'anders' }),
    ]);
    replaceBoard(doc, old);
    expect(boardElements(doc)).toEqual(boardElements(old));
  });

  it('wird beim Export zu Überschriften, Absätzen, Bildern und Seitenlinks', () => {
    const nodes = boardToPm(board());
    expect(nodes.map((n) => n.type)).toEqual(['heading', 'paragraph', 'pageLink', 'image']);
    expect(nodes[1]!.content).toEqual([{ type: 'text', text: 'Fotosynthese #bio' }]);
  });
});
