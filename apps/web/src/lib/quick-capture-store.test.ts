import { describe, expect, it } from 'vitest';
import { sharedDraft } from './quick-capture-store';

describe('sharedDraft', () => {
  it('Titel wird die Aufgabe, der Link kommt in die Seite', () => {
    expect(sharedDraft({ title: 'Artikel', text: 'https://example.com/a' })).toEqual({
      text: 'Artikel',
      note: 'https://example.com/a',
    });
    expect(sharedDraft({ text: 'Schau mal: https://example.com/a', url: '' })).toEqual({
      text: 'Schau mal:',
      note: 'https://example.com/a',
    });
  });
  it('nur Link, nur Text, mehrere Zeilen, leer', () => {
    expect(sharedDraft({ url: 'https://example.com' })).toEqual({ text: 'https://example.com' });
    expect(sharedDraft({ text: 'Milch kaufen' })).toEqual({ text: 'Milch kaufen' });
    expect(sharedDraft({ text: 'Rezept\nMehl\nEier' })).toEqual({
      text: 'Rezept',
      note: 'Mehl\nEier',
    });
    expect(sharedDraft({})).toEqual({ text: '' });
  });
});
