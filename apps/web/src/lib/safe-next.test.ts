import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-next';

describe('safeNext', () => {
  it('lässt nur Pfade der eigenen Adresse zu', () => {
    expect(safeNext('/oauth/authorize?a=1&b=x%2Fy')).toBe('/oauth/authorize?a=1&b=x%2Fy');
    for (const bad of [
      null,
      '',
      'x',
      'https://a.example.com',
      '//a.example.com',
      '/\\a.example.com',
      '/\t/a.example.com',
    ])
      expect(safeNext(bad), String(bad)).toBe('/');
  });
});
