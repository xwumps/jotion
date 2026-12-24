import { expect, it } from 'vitest';
import { matchTags } from './tags';

it('Tags: genauer Treffer, Anfang, Mitte, dann nach Anzahl', () => {
  const t = (tag: string, count: number) => ({ tag, label: tag, count });
  const all = [t('hausschule', 9), t('schule', 1), t('schule/mathe', 2), t('schule/bio', 5)];
  expect(matchTags(all, '#Schule').map((x) => x.tag)).toEqual([
    'schule',
    'schule/bio',
    'schule/mathe',
    'hausschule',
  ]);
  expect(matchTags(all, '#')).toHaveLength(4);
});
