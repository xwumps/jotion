import { describe, expect, it } from 'vitest';
import { parseCardImport } from './contracts-cards';

describe('parseCardImport', () => {
  it('Quizlet: Tab zwischen Begriff und Definition', () => {
    expect(parseCardImport('house\tHaus; Heim\r\n\r\ntree\tBaum\nnur links\n')).toEqual({
      cards: [
        { front: 'house', back: 'Haus; Heim' },
        { front: 'tree', back: 'Baum' },
      ],
      skipped: 1,
    });
  });
  it('Semikolon, auch mit Anführungszeichen', () => {
    expect(parseCardImport('"a;b";c\n"Hallo" sagen;to say hello\nx;"eins\nzwei"').cards).toEqual([
      { front: 'a;b', back: 'c' },
      { front: '"Hallo" sagen', back: 'to say hello' },
      { front: 'x', back: 'eins zwei' },
    ]);
  });
  it('Anki: Kopfzeilen, HTML und Verwaltungsspalten', () => {
    const text =
      '#separator:tab\n#html:true\n#guid column:1\n#deck column:2\nabc\tBio\tWas ist <b>DNA</b>?\tErbgut<br>A&amp;T\ttag';
    expect(parseCardImport(text).cards).toEqual([{ front: 'Was ist DNA?', back: 'Erbgut A&T' }]);
  });
  it('kleiner als bleibt stehen', () => {
    expect(parseCardImport('a < b\tb > a').cards).toEqual([{ front: 'a < b', back: 'b > a' }]);
  });
  it('leerer Text', () => {
    expect(parseCardImport(' \n')).toEqual({ cards: [], skipped: 0 });
  });
});
