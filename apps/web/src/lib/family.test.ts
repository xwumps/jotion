import type { FamilyChoreDto, FamilyDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import { allDone, applyCheck, freeColor } from './family';

const chore = (c: Partial<FamilyChoreDto>): FamilyChoreDto => ({
  id: 'c',
  title: 'Müll',
  icon: null,
  personIds: ['a', 'b'],
  turn: 'each',
  weekdays: [1],
  startDay: '2026-01-05',
  stars: 2,
  ...c,
});
const data = (c: FamilyChoreDto): FamilyDto => ({
  people: ['a', 'b'].map((id) => ({
    id,
    name: id,
    color: 'blue',
    icon: null,
    userId: null,
    stars: 0,
  })),
  events: [],
  chores: [c],
  checks: [],
  rewards: [],
  redeemed: [],
  notes: [],
});
const day = '2026-01-05';
const stars = (d: FamilyDto) => d.people.map((p) => p.stars);

describe('Häkchen im Browser', () => {
  it('rechnet Sterne wie der Server: jede Person für sich', () => {
    const c = chore({});
    let d = applyCheck(data(c), { chore: c, day }, 'a', true);
    d = applyCheck(d, { chore: c, day }, 'a', true);
    expect(stars(d)).toEqual([2, 0]);
    expect(allDone(d, 'a', day, day)).toBe(true);
    expect(allDone(d, 'b', day, day)).toBe(false);
    expect(stars(applyCheck(d, { chore: c, day }, 'a', false))).toEqual([0, 0]);
  });
  it('wer einspringt, bekommt die Sterne statt der anderen Person', () => {
    const c = chore({ turn: 'day' });
    let d = applyCheck(data(c), { chore: c, day }, 'a', true);
    d = applyCheck(d, { chore: c, day }, 'b', true);
    expect(stars(d)).toEqual([0, 2]);
    expect(d.checks).toHaveLength(1);
  });
  it('vergibt freie Farben zuerst', () => {
    expect(freeColor([])).toBe('blue');
    expect(freeColor([{ color: 'blue' }])).toBe('pink');
  });
});
