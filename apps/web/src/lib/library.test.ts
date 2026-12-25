import type { LibraryItemDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import {
  filterLibrary,
  libraryTags,
  looksLikeUrl,
  markRuns,
  NO_FILTER,
  shelf,
  urlIn,
} from './library';

const item = (x: Partial<LibraryItemDto>) =>
  ({
    kind: 'link',
    title: '',
    tags: [],
    note: '',
    status: 'later',
    favorite: false,
    ...x,
  }) as LibraryItemDto;

describe('Bibliothek', () => {
  it('erkennt Adressen', () => {
    for (const s of ['https://example.com/a', 'example.com', 'www.example.com/a?b=1'])
      expect(looksLikeUrl(s), s).toBe(true);
    for (const s of ['Momo', 'Harry Potter 1', 'z.B. so', 'https://a b'])
      expect(looksLikeUrl(s), s).toBe(false);
    expect(urlIn('Lies mal (https://example.com/a).')).toBe('https://example.com/a');
    expect(urlIn('kein Link')).toBeNull();
  });

  it('filtert nach Art, Text, Schlagwort und Favorit', () => {
    const a = item({ kind: 'movie', title: 'Film', tags: ['Abend'], favorite: true });
    const b = item({
      kind: 'book',
      title: 'Momo',
      author: 'Michael Ende',
      tags: ['abend', 'Schule'],
    });
    expect(filterLibrary([a, b], { ...NO_FILTER, kind: 'video' })).toEqual([a]);
    expect(filterLibrary([a, b], { ...NO_FILTER, text: 'ende mo' })).toEqual([b]);
    expect(filterLibrary([a, b], { ...NO_FILTER, tag: 'Abend' })).toEqual([a, b]);
    expect(filterLibrary([a, b], { ...NO_FILTER, favorite: true })).toEqual([a]);
    expect(libraryTags([a, b])).toEqual(['Abend', 'Schule']);
  });

  it('sortiert Fertiges nach Abschluss', () => {
    const old = item({ status: 'done', finishedOn: '2026-01-02' });
    const fresh = item({ status: 'done', finishedOn: '2026-03-02' });
    expect(shelf([old, fresh], 'done')).toEqual([fresh, old]);
  });

  it('teilt Textstücke an Markierungen, auch über Auszeichnungen hinweg', () => {
    const runs = [{ s: 'Ein ' }, { s: 'nasses', b: true as const }, { s: ' Moor' }];
    expect(markRuns(runs, [{ id: 'x', start: 2, end: 7 }])).toEqual([
      { s: 'Ei' },
      { s: 'n ', mark: 'x' },
      { s: 'nas', b: true, mark: 'x' },
      { s: 'ses', b: true },
      { s: ' Moor' },
    ]);
    expect(markRuns(runs, [])).toBe(runs);
  });
});
