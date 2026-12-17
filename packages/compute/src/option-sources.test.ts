import { describe, expect, it } from 'vitest';
import { applyOptionSource } from './option-sources';

const A = '01890000-0000-7000-8000-00000000000a';
const B = '01890000-0000-7000-8000-00000000000b';
const C = '01890000-0000-7000-8000-00000000000c';

describe('Optionen aus einer Datenbank', () => {
  it('legt fehlende an, ordnet gleichnamige zu und benennt mit der Zeile um', () => {
    const start = [{ id: 'o1', name: 'mathematik', color: 'red' as const }];
    const first = applyOptionSource(start, [
      { id: A, title: 'Mathematik' },
      { id: B, title: 'Deutsch' },
      { id: C, title: '  ' },
    ]);
    expect(first.changed).toBe(true);
    expect(first.options).toHaveLength(2);
    expect(first.options[0]).toMatchObject({ id: 'o1', name: 'mathematik', rowId: A });
    expect(first.options[1]).toMatchObject({ name: 'Deutsch', rowId: B });
    expect(first.options[1]!.color).not.toBe('default');

    // unverändert: nichts zu tun
    expect(
      applyOptionSource(first.options, [
        { id: A, title: 'mathematik' },
        { id: B, title: 'Deutsch' },
      ]).changed,
    ).toBe(false);

    // Umbenennen behält die ID, gelöschte Zeile lässt die Option stehen
    const renamed = applyOptionSource(first.options, [{ id: A, title: 'Mathe' }]);
    expect(renamed.options.map((o) => [o.id, o.name, o.rowId])).toEqual([
      ['o1', 'Mathe', A],
      [first.options[1]!.id, 'Deutsch', undefined],
    ]);
  });

  it('kollidiert ein neuer Name mit einer anderen Option, bleibt der alte', () => {
    const opts = [
      { id: 'o1', name: 'Mathe', color: 'red' as const, rowId: A },
      { id: 'o2', name: 'Deutsch', color: 'blue' as const },
    ];
    const r = applyOptionSource(opts, [{ id: A, title: 'Deutsch' }]);
    expect(r.options.find((o) => o.id === 'o1')!.name).toBe('Mathe');
  });
});
