import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { searchEmojis, type EmojiData } from './lib/icon-data';

/** Emoji-Vorschläge nach ":" im Editor, gegen die beim Build erzeugten Daten. */
const data = JSON.parse(
  readFileSync(join(__dirname, '../public/icon-data/emoji.json'), 'utf8'),
) as EmojiData;

describe('Emoji-Suche', () => {
  it('findet deutsch und englisch, Namensanfang zuerst', () => {
    expect(searchEmojis(data, 'rakete', 'de')[0]).toEqual({ emoji: '🚀', name: 'Rakete' });
    expect(searchEmojis(data, 'rocket', 'en')[0]).toEqual({ emoji: '🚀', name: 'rocket' });
    expect(searchEmojis(data, 'herz', 'de').length).toBeGreaterThan(3);
  });

  it('höchstens acht Treffer, unbekannte Wörter ergeben nichts', () => {
    expect(searchEmojis(data, 'ge', 'de')).toHaveLength(8);
    expect(searchEmojis(data, 'xyzqq', 'de')).toEqual([]);
  });
});
