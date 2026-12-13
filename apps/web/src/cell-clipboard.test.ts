import type { PropertyDto, RowDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import { cellToText, textToValue } from './components/database/cell-clipboard';

const prop = (type: string, config: Record<string, unknown> = {}) =>
  ({ id: 'p', name: 'Spalte', type, config }) as unknown as PropertyDto;
const row = (value: unknown, title = 'Titel') =>
  ({ id: 'r', title, values: { p: value } }) as unknown as RowDto;
const opts = {
  options: [
    { id: 'a', name: 'Offen', color: 'red' },
    { id: 'b', name: 'Erledigt', color: 'green' },
  ],
};

describe('Zellen kopieren und einfügen', () => {
  it('kopiert Werte als Text, Optionen über den Namen', () => {
    expect(cellToText(prop('title'), row(null, 'Einkaufen'))).toBe('Einkaufen');
    expect(cellToText(prop('number'), row(4.5))).toBe('4.5');
    expect(cellToText(prop('select', opts), row('b'))).toBe('Erledigt');
    expect(cellToText(prop('multi_select', opts), row(['a', 'b']))).toBe('Offen, Erledigt');
    expect(cellToText(prop('date'), row({ start: '2026-12-01', end: '2026-12-03' }))).toBe(
      '2026-12-01 → 2026-12-03',
    );
    expect(cellToText(prop('text'), row(null))).toBe('');
  });

  it('fügt passenden Text als Wert ein und lehnt Unpassendes ab', () => {
    expect(textToValue(prop('number'), '1234,5')).toBe(1234.5);
    expect(textToValue(prop('number'), 'abc')).toBeUndefined();
    expect(textToValue(prop('select', opts), ' erledigt ')).toBe('b');
    expect(textToValue(prop('select', opts), 'Neu')).toBeUndefined();
    expect(textToValue(prop('multi_select', opts), 'Offen, Erledigt')).toEqual(['a', 'b']);
    expect(textToValue(prop('date'), '2026-12-01 → 2026-12-03')).toMatchObject({
      start: '2026-12-01',
      end: '2026-12-03',
    });
    expect(textToValue(prop('text'), '  ')).toBeNull();
    expect(textToValue(prop('title'), 'Zeile 1\nZeile 2')).toBe('Zeile 1 Zeile 2');
  });
});
