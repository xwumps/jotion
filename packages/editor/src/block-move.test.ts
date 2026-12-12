import { getSchema } from '@tiptap/core';
import { Node as PMNode } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { moveBlocks } from './block-selection';
import { jotionExtensions } from './extensions';

const schema = getSchema(jotionExtensions({ collaborative: true }));
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (content: unknown[]) => PMNode.fromJSON(schema, { type: 'doc', content });
const texts = (s: EditorState) => {
  const out: string[] = [];
  s.doc.forEach((n) => out.push(n.textContent));
  return out;
};
/** Zustand mit Cursor im n-ten Block der obersten Ebene, Offset 1 im Text. */
function at(d: PMNode, index: number) {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += d.child(i).nodeSize;
  return EditorState.create({ doc: d, selection: TextSelection.create(d, pos + 2) });
}

describe('Blöcke verschieben (Strg/⌘ + Shift + ↑/↓)', () => {
  it('tauscht mit dem Nachbarn und behält den Cursor im Block', () => {
    const s = at(doc([p('A'), p('B'), p('C')]), 1);
    const up = s.apply(moveBlocks(s, -1)!);
    expect(texts(up)).toEqual(['B', 'A', 'C']);
    expect(up.selection.$from.parent.textContent).toBe('B');
    const down = up.apply(moveBlocks(up, 1)!);
    const down2 = down.apply(moveBlocks(down, 1)!);
    expect(texts(down2)).toEqual(['A', 'C', 'B']);
    expect(moveBlocks(down2, 1)).toBeNull();
  });

  it('verschiebt einen Toggle als Ganzes, auch mit dem Cursor im Titel', () => {
    const toggle = {
      type: 'details',
      attrs: { open: true },
      content: [
        { type: 'detailsSummary', content: [{ type: 'text', text: 'T' }] },
        { type: 'detailsContent', content: [p('innen')] },
      ],
    };
    const s = at(doc([p('A'), toggle]), 1);
    // Cursor in den Titel des Toggles
    const inSummary = EditorState.create({
      doc: s.doc,
      selection: TextSelection.create(s.doc, s.doc.child(0).nodeSize + 2),
    });
    expect(inSummary.selection.$from.parent.type.name).toBe('detailsSummary');
    const up = inSummary.apply(moveBlocks(inSummary, -1)!);
    expect(up.doc.child(0).type.name).toBe('details');
    expect(up.doc.child(1).textContent).toBe('A');
    expect(up.selection.$from.parent.type.name).toBe('detailsSummary');
  });

  it('verschiebt Listenpunkte innerhalb der Liste', () => {
    const li = (t: string) => ({ type: 'listItem', content: [p(t)] });
    const d = doc([{ type: 'bulletList', content: [li('eins'), li('zwei')] }]);
    // Cursor im zweiten Punkt: doc > bulletList > listItem > paragraph
    const pos = 1 + d.child(0).child(0).nodeSize + 2;
    const s = EditorState.create({ doc: d, selection: TextSelection.create(d, pos) });
    const up = s.apply(moveBlocks(s, -1)!);
    expect(up.doc.child(0).child(0).textContent).toBe('zwei');
    expect(up.doc.child(0).child(1).textContent).toBe('eins');
    expect(moveBlocks(up, -1)).toBeNull();
  });
});
