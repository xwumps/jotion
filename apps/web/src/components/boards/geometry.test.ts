import type { BoardElement } from '@jotion/editor/board';
import { describe, expect, it } from 'vitest';
import {
  align,
  elementBox,
  hitTest,
  inSelection,
  lineGeometry,
  linePoints,
  scaleElement,
  simplify,
  snapBox,
  strokeElement,
  strokeOutline,
  topHit,
  unionBox,
  type Lookup,
} from './geometry';
import { fitText, wrapText } from './text';

const el = (type: BoardElement['type'], props: Partial<BoardElement> = {}): BoardElement => ({
  id: type,
  type,
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  z: 0,
  color: 'default',
  size: 'm',
  text: '',
  ...props,
});
const among =
  (...list: BoardElement[]): Lookup =>
  (id) =>
    list.find((e) => e.id === id);
const nobody = among();

describe('Treffer', () => {
  it('beachtet die Form: Ecken von Ellipse und Raute zählen nicht', () => {
    const corner = { x: 4, y: 4 };
    expect(hitTest(el('shape', { shape: 'rect' }), corner, 0, nobody)).toBe(true);
    expect(hitTest(el('shape', { shape: 'ellipse' }), corner, 0, nobody)).toBe(false);
    expect(hitTest(el('shape', { shape: 'diamond' }), corner, 0, nobody)).toBe(false);
    expect(hitTest(el('shape', { shape: 'diamond' }), { x: 50, y: 5 }, 0, nobody)).toBe(true);
  });

  it('Stift: nur nahe am Strich, nicht im ganzen Kasten', () => {
    const pen = el('pen', { x: 10, y: 10, pts: [0, 0, 0.5, 100, 100, 0.5] });
    expect(hitTest(pen, { x: 61, y: 60 }, 2, nobody)).toBe(true);
    expect(hitTest(pen, { x: 100, y: 20 }, 2, nobody)).toBe(false);
  });

  it('Rahmen: Rand und Titel, das Innere bleibt frei', () => {
    const frame = el('frame', { w: 400, h: 300 });
    expect(hitTest(frame, { x: 200, y: 150 }, 5, nobody)).toBe(false);
    expect(hitTest(frame, { x: 2, y: 150 }, 5, nobody)).toBe(true);
    expect(hitTest(frame, { x: 40, y: -12 }, 5, nobody)).toBe(true);
  });

  it('nimmt das oberste Element', () => {
    const a = el('note', { id: 'a' });
    const b = el('note', { id: 'b', x: 50 });
    expect(topHit([a, b], { x: 70, y: 50 }, 0, nobody)?.id).toBe('b');
    expect(topHit([a, b], { x: 20, y: 50 }, 0, nobody)?.id).toBe('a');
    expect(topHit([a, b], { x: 300, y: 50 }, 0, nobody)).toBeNull();
  });

  it('Auswahlkasten: Linien nur, wenn sie wirklich hindurchgehen', () => {
    const line = el('line', { x: 0, y: 0, x2: 100, y2: 100 });
    expect(inSelection(line, { x: 60, y: 0, w: 40, h: 20 }, nobody)).toBe(false);
    expect(inSelection(line, { x: 40, y: 40, w: 20, h: 20 }, nobody)).toBe(true);
    const frame = el('frame', { w: 400, h: 300 });
    expect(inSelection(frame, { x: 10, y: 10, w: 50, h: 50 }, nobody)).toBe(false);
  });
});

describe('Linien haften', () => {
  const a = el('note', { id: 'a' });
  const b = el('shape', { id: 'b', x: 300, shape: 'ellipse' });
  const line = el('line', { from: 'a', to: 'b', x: 1, y: 1, x2: 2, y2: 2 });

  it('endet am Rand der Elemente und folgt ihnen', () => {
    const g = lineGeometry(line, among(a, b));
    expect(g.a).toEqual({ x: 105, y: 50 });
    expect(g.b).toEqual({ x: 295, y: 50 });
    const moved = lineGeometry(line, among(a, { ...b, x: 0, y: 300 }));
    expect(moved.a).toEqual({ x: 50, y: 105 });
    expect(moved.b).toEqual({ x: 50, y: 295 });
  });

  it('fehlt ein Element, gilt die gespeicherte Stelle', () => {
    expect(lineGeometry(line, among(a)).b).toEqual({ x: 2, y: 2 });
  });

  it('geschwungen: verlässt die Seite, die zum Ziel zeigt', () => {
    const g = lineGeometry({ ...line, curve: true }, among(a, b));
    expect(g.a).toEqual({ x: 105, y: 50 });
    expect(g.c![0].x).toBeGreaterThan(g.a.x);
    expect(linePoints(g).at(-1)).toEqual(g.b);
  });
});

describe('Grenzen', () => {
  it('fasst Elemente zusammen, auch Linien', () => {
    const boxes = [el('note'), el('line', { x: 200, y: -50, x2: 150, y2: 20 })].map((e) =>
      elementBox(e, nobody),
    );
    expect(unionBox(boxes)).toEqual({ x: 0, y: -50, w: 200, h: 150 });
    expect(unionBox([])).toBeNull();
  });

  it('skaliert Punkte und Linien mit', () => {
    const from = { x: 0, y: 0, w: 100, h: 100 };
    const to = { x: 0, y: 0, w: 200, h: 50 };
    const pen = scaleElement(el('pen', { pts: [0, 0, 0.5, 100, 100, 0.7] }), from, to);
    expect(pen).toMatchObject({ w: 200, h: 50, pts: [0, 0, 0.5, 200, 50, 0.7] });
    expect(scaleElement(el('line', { x2: 50, y2: 50 }), from, to)).toEqual({
      x: 0,
      y: 0,
      x2: 100,
      y2: 25,
    });
  });

  it('rastet an Kanten ein und zeigt die Hilfslinie', () => {
    const box = { x: 103, y: 200, w: 100, h: 100 };
    const snap = snapBox(box, [{ x: 100, y: 0, w: 60, h: 60 }], 5);
    expect(snap.d).toEqual({ x: -3, y: 0 });
    expect(snap.guides).toEqual([{ axis: 'x', at: 100, from: 0, to: 300 }]);
    expect(snapBox(box, [{ x: 500, y: 900, w: 60, h: 60 }], 5).guides).toEqual([]);
  });

  it('richtet aus und verteilt gleichmäßig', () => {
    const boxes = [
      { x: 0, y: 0, w: 10, h: 10 },
      { x: 12, y: 5, w: 10, h: 10 },
      { x: 90, y: 9, w: 10, h: 10 },
    ];
    expect(align(boxes, 'left').map((d) => d.x)).toEqual([0, -12, -90]);
    expect(align(boxes, 'spreadX').map((d) => d.x)).toEqual([0, 33, 0]);
  });
});

describe('Striche und Text', () => {
  it('vereinfacht gerade Strecken und behält Ecken', () => {
    const straight = Array.from({ length: 50 }, (_, i) => [i, 0, 0.5]).flat();
    expect(simplify(straight, 0.3)).toEqual([0, 0, 0.5, 49, 0, 0.5]);
    expect(simplify([0, 0, 1, 10, 0, 1, 10, 10, 1], 0.3)).toHaveLength(9);
  });

  it('speichert Punkte relativ zur Ecke', () => {
    expect(strokeElement([-10, 20, 0.5, 30, 5, 0.5], 0.3)).toEqual({
      x: -10,
      y: 5,
      w: 40,
      h: 15,
      pts: [0, 15, 0.5, 40, 0, 0.5],
    });
  });

  it('zeichnet auch einen einzelnen Punkt', () => {
    expect(strokeOutline([5, 5, 0.5], 4)).toMatch(/^M3 5a2 2/);
    expect(strokeOutline([0, 0, 0.5, 50, 0, 0.5], 4)).not.toContain('NaN');
  });

  it('bricht Text um und macht ihn passend', () => {
    const measure = (s: string, font: number) => s.length * font * 0.5;
    expect(wrapText('eins zwei drei', 45, 10, false, measure)).toEqual(['eins zwei', 'drei']);
    expect(wrapText('abcdefghij', 25, 10, false, measure)).toEqual(['abcde', 'fghij']);
    expect(wrapText('a\n\nb', 50, 10, false, measure)).toEqual(['a', '', 'b']);
    expect(fitText('kurz', 100, 100, 20, measure).font).toBe(20);
    const small = fitText('ein ziemlich langer Text für einen kleinen Zettel', 80, 40, 20, measure);
    expect(small.font).toBeLessThan(20);
  });
});
