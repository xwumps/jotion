import { describe, expect, it } from 'vitest';
import { bannerFor, parseAppearance } from './appearance';

describe('Darstellung', () => {
  it('unbekannte oder kaputte Werte fallen auf den Standard zurück', () => {
    const standard = { accent: 'blue', look: 'classic', banner: 'auto', hidden: [] };
    expect(parseAppearance(null)).toEqual(standard);
    expect(parseAppearance('{kaputt')).toEqual(standard);
    expect(parseAppearance('null')).toEqual(standard);
    expect(
      parseAppearance('{"accent":"neon","look":"paper","hidden":["recent","x"],"banner":3}'),
    ).toEqual({ ...standard, look: 'paper', hidden: ['recent'] });
  });
  it('Banner nach Tageszeit, eigene Wahl geht vor', () => {
    expect([2, 8, 13, 19, 23].map((h) => bannerFor('auto', h))).toEqual([
      'night',
      'sunset',
      'ocean',
      'aurora',
      'night',
    ]);
    expect(bannerFor('candy', 2)).toBe('candy');
  });
});
