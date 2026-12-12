import type { RowDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import { nestRows, withAddLines } from './components/database/sub-items';

const P = 'parent';
const row = (id: string, parent?: string): RowDto =>
  ({ id, title: id, values: { [P]: parent ? [parent] : [] } }) as unknown as RowDto;
const show = (rows: RowDto[], open: string[] = []) =>
  nestRows(rows, P, new Set(open)).map((n) => `${'-'.repeat(n.depth)}${n.row.id}(${n.childCount})`);

describe('Unterelemente schachteln', () => {
  const rows = [row('a'), row('a1', 'a'), row('b'), row('a2', 'a'), row('a1x', 'a1')];
  it('eingeklappt: nur oberste Ebene, mit Anzahl der Unterelemente', () => {
    expect(show(rows)).toEqual(['a(2)', 'b(0)']);
  });
  it('aufgeklappt: Kinder eingerückt in Abfragereihenfolge, auch mehrstufig', () => {
    expect(show(rows, ['a'])).toEqual(['a(2)', '-a1(1)', '-a2(0)', 'b(0)']);
    expect(show(rows, ['a', 'a1'])).toEqual(['a(2)', '-a1(1)', '--a1x(0)', '-a2(0)', 'b(0)']);
  });
  it('Eltern nicht geladen oder herausgefiltert: Zeile steht oben', () => {
    expect(show([row('x', 'fehlt'), row('y')])).toEqual(['x(0)', 'y(0)']);
  });
  it('Zyklus verschwindet nicht', () => {
    expect(show([row('p', 'q'), row('q', 'p')])).toEqual(['p(1)']);
    expect(show([row('p', 'q'), row('q', 'p')], ['p'])).toEqual(['p(1)', '-q(1)']);
  });
});

describe('Zeilen "Neues Unterelement"', () => {
  it('stehen hinter den Kindern jedes aufgeklappten Eintrags', () => {
    const rows = [row('a'), row('a1', 'a'), row('a1x', 'a1'), row('b')];
    const lines = withAddLines(nestRows(rows, P, new Set(['a', 'a1', 'b']))).map((l) =>
      l.kind === 'row' ? `${l.depth}:${l.row.id}` : `${l.depth}:+${l.parentId}`,
    );
    expect(lines).toEqual(['0:a', '1:a1', '2:a1x', '2:+a1', '1:+a', '0:b', '1:+b']);
  });
});
