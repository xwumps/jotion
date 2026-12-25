import type { StudyCardDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import { checkAnswer, choices, gameCards, plainText } from './card-games';

const p = (text: string) => [{ type: 'paragraph', content: [{ type: 'text', text }] }];
const card = (front: string, back: string, reverse = false): StudyCardDto => ({
  pageId: 'p',
  blockId: `${front}${reverse}`,
  reverse,
  deck: 'Test',
  front: p(front),
  back: p(back),
  isNew: true,
  next: [0, 0, 0, 0],
});

describe('Lernspiele', () => {
  it('liest Text und lässt Bilder und leere Seiten aus', () => {
    expect(plainText(p('  der   Hund '))).toBe('der Hund');
    expect(plainText([...p('Bild'), { type: 'image', attrs: {} }])).toBe('');
    const list = gameCards(
      [card('dog', 'Hund'), card('hound', 'hund.'), card('cat', ''), card('Hund', 'dog', true)],
      'match',
    );
    expect(list.map((c) => c.front)).toEqual(['dog']);
  });

  it('bietet die richtige und drei andere Antworten an', () => {
    const all = gameCards(
      ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => card(x, `Antwort ${x}`)),
      'quiz',
    );
    for (let i = 0; i < 20; i++) {
      const c = choices(all[0]!, all);
      expect(c).toHaveLength(4);
      expect(new Set(c).size).toBe(4);
      expect(c).toContain('Antwort a');
    }
  });

  it('prüft getippte Antworten nachsichtig, aber nicht bei Zahlen', () => {
    expect(checkAnswer(' die KATZE ', 'die Katze!')).toBe('right');
    expect(checkAnswer('laufen', 'laufen / rennen')).toBe('right');
    expect(checkAnswer('Photosynthese', 'Photosynthese (in Pflanzen)')).toBe('right');
    expect(checkAnswer('Fotosynthese', 'Photosynthese')).toBe('close');
    expect(checkAnswer('Hand', 'Hund')).toBe('wrong');
    expect(checkAnswer('im Jahr 1788', 'im Jahr 1789')).toBe('wrong');
    expect(checkAnswer('  ', 'Hund')).toBe('wrong');
  });
});
