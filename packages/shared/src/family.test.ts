import { describe, expect, it } from 'vitest';
import { familyEventSchema, type FamilyChoreDto, type FamilyEventDto } from './contracts-family';
import { choreFor, concerns, dutiesOn, eventOn, eventsOn, parseFamilyLine } from './family';

const event = (e: Partial<FamilyEventDto>): FamilyEventDto => ({
  id: 'e',
  title: 'Termin',
  personIds: [],
  helperId: null,
  day: '2026-01-05',
  endDay: null,
  startTime: null,
  endTime: null,
  place: null,
  note: null,
  repeat: 'none',
  weekdays: [],
  until: null,
  skipped: [],
  ...e,
});
const chore = (c: Partial<FamilyChoreDto>): FamilyChoreDto => ({
  id: 'c',
  title: 'Müll',
  icon: null,
  personIds: ['a', 'b'],
  turn: 'each',
  weekdays: [1, 4],
  startDay: '2026-01-05',
  stars: 1,
  ...c,
});
const days = (e: Partial<FamilyEventDto>, from: string, count: number) =>
  Array.from({ length: count }, (_, i) =>
    new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10),
  ).filter((d) => eventOn(event(e), d));

describe('Wiederholungen', () => {
  it('ohne Wiederholung: jeder Tag von Anfang bis Ende', () => {
    expect(days({}, '2026-01-01', 14)).toEqual(['2026-01-05']);
    expect(days({ endDay: '2026-01-07' }, '2026-01-01', 14)).toHaveLength(3);
  });
  it('wöchentlich an mehreren Tagen, mit Ausfall und Ende', () => {
    expect(
      days(
        { repeat: 'weekly', weekdays: [2, 4], skipped: ['2026-01-08'], until: '2026-01-15' },
        '2026-01-01',
        31,
      ),
    ).toEqual(['2026-01-06', '2026-01-13', '2026-01-15']);
    expect(days({ repeat: 'weekly' }, '2026-01-01', 15)).toEqual(['2026-01-05', '2026-01-12']);
  });
  it('alle zwei Wochen zählt Kalenderwochen, auch über den Jahreswechsel', () => {
    expect(days({ repeat: 'biweekly', day: '2025-12-31' }, '2025-12-29', 35)).toEqual([
      '2025-12-31',
      '2026-01-14',
      '2026-01-28',
    ]);
  });
  it('monatlich und jährlich weichen auf den letzten Tag aus', () => {
    expect(days({ repeat: 'monthly', day: '2026-01-31' }, '2026-01-01', 120)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
    const leap = event({ repeat: 'yearly', day: '2024-02-29' });
    expect(eventOn(leap, '2026-02-28')).toBe(true);
    expect(eventOn(leap, '2028-02-28')).toBe(false);
    expect(eventOn(leap, '2028-02-29')).toBe(true);
  });
  it('sortiert Ganztägiges vor Uhrzeiten', () => {
    const list = [
      event({ title: 'Spät', startTime: '18:00' }),
      event({ title: 'Früh', startTime: '08:00' }),
      event({ title: 'Ganztags' }),
    ];
    expect(eventsOn(list, '2026-01-05').map((e) => e.title)).toEqual(['Ganztags', 'Früh', 'Spät']);
  });
  it('lehnt unmögliche Termine ab', () => {
    const ok = { title: 'T', personIds: [], day: '2026-01-05' };
    expect(familyEventSchema.safeParse(ok).success).toBe(true);
    for (const bad of [
      { endDay: '2026-01-04' },
      { until: '2026-01-01' },
      { endTime: '10:00' },
      { startTime: '10:00', endTime: '09:00' },
      { startTime: '25:00' },
      { weekdays: [8] },
    ])
      expect(familyEventSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
  });
});

describe('Aufgabenplan', () => {
  it('alle, reihum oder wochenweise', () => {
    expect(choreFor(chore({}), '2026-01-06')).toBeNull();
    expect(choreFor(chore({}), '2026-01-01')).toBeNull();
    expect(choreFor(chore({}), '2026-01-08')).toEqual(['a', 'b']);
    const by = (turn: 'day' | 'week') =>
      ['2026-01-05', '2026-01-08', '2026-01-12', '2026-01-15', '2026-01-19'].map(
        (d) => choreFor(chore({ turn }), d)![0],
      );
    expect(by('day')).toEqual(['a', 'b', 'a', 'b', 'a']);
    expect(by('week')).toEqual(['a', 'a', 'b', 'b', 'a']);
  });
  it('reihum stimmt auch, wenn der Start mitten in der Woche liegt', () => {
    const c = chore({ turn: 'day', personIds: ['a', 'b', 'c'], startDay: '2026-01-07' });
    expect(
      ['2026-01-08', '2026-01-12', '2026-01-15', '2026-01-19'].map((d) => choreFor(c, d)![0]),
    ).toEqual(['a', 'b', 'c', 'a']);
  });
  it('einmalige Aufgaben bleiben heute stehen, bis sie erledigt sind', () => {
    const once = chore({ weekdays: [], personIds: ['a'] });
    const on = (checks: { choreId: string; personId: string; day: string }[], day: string) =>
      dutiesOn([once], checks, day, '2026-01-07');
    expect(on([], '2026-01-07')).toMatchObject([
      { personId: 'a', day: '2026-01-05', doneBy: null },
    ]);
    expect(on([], '2026-01-06')).toEqual([]);
    const done = [{ choreId: 'c', personId: 'a', day: '2026-01-05' }];
    expect(on(done, '2026-01-07')).toEqual([]);
    expect(on(done, '2026-01-05')).toMatchObject([{ doneBy: 'a' }]);
  });
  it('wer einspringt, zählt; ohne Person ist es für alle offen', () => {
    const turn = chore({ turn: 'day' });
    const swap = [{ choreId: 'c', personId: 'b', day: '2026-01-05' }];
    expect(dutiesOn([turn], swap, '2026-01-05', '2026-01-05')).toMatchObject([
      { personId: 'a', doneBy: 'b' },
    ]);
    expect(dutiesOn([chore({ personIds: [] })], [], '2026-01-05', '2026-01-05')).toMatchObject([
      { personId: null, doneBy: null },
    ]);
    // Bei "alle" hat jede Person ihr eigenes Häkchen
    expect(dutiesOn([chore({})], swap, '2026-01-05', '2026-01-05').map((d) => d.doneBy)).toEqual([
      null,
      'b',
    ]);
  });
  it('Termine für alle und Begleitung gehen eine Person an', () => {
    expect(concerns({ personIds: [], helperId: null }, 'a')).toBe(true);
    expect(concerns({ personIds: ['b'], helperId: 'a' }, 'a')).toBe(true);
    expect(concerns({ personIds: ['b'], helperId: null }, 'a')).toBe(false);
  });
});

describe('Eingabezeile', () => {
  const people = [
    { id: 'm', name: 'Mia' },
    { id: 'a', name: 'Anna' },
    { id: 'l', name: 'Anna-Lena' },
  ];
  // Montag, 10 Uhr
  const read = (text: string) =>
    parseFamilyLine(text, { today: '2026-01-05', nowMinutes: 600, people });

  it('Person, Titel, Wochentag und Uhrzeit', () => {
    expect(read('Mia Fußball jeden Dienstag 17:00-18:30')).toEqual({
      title: 'Fußball',
      personIds: ['m'],
      day: '2026-01-06',
      startTime: '17:00',
      endTime: '18:30',
      repeat: 'weekly',
      weekdays: [2],
    });
    expect(read('Zahnarzt Mia und Anna morgen 9 Uhr')).toMatchObject({
      title: 'Zahnarzt',
      personIds: ['m', 'a'],
      day: '2026-01-06',
      startTime: '09:00',
      repeat: 'none',
    });
  });
  it('mehrere Tage, alle zwei Wochen, täglich', () => {
    expect(read('Training montags und donnerstags 8 Uhr')).toMatchObject({
      title: 'Training',
      day: '2026-01-05',
      repeat: 'weekly',
      weekdays: [1, 4],
      startTime: '08:00',
    });
    expect(read('Papa-Wochenende jeden zweiten Freitag')).toMatchObject({
      title: 'Papa-Wochenende',
      day: '2026-01-09',
      repeat: 'biweekly',
      weekdays: [5],
    });
    expect(read('Vitamine täglich')).toMatchObject({ title: 'Vitamine', repeat: 'daily' });
    expect(read('Anna swimming every Tuesday and Friday')).toMatchObject({
      title: 'swimming',
      personIds: ['a'],
      weekdays: [2, 5],
    });
  });
  it('verwechselt keine Namen und lässt den Titel nie leer', () => {
    expect(read('Anna-Lena: Klavier')).toMatchObject({ title: 'Klavier', personIds: ['l'] });
    expect(read('Miami-Reise')).toMatchObject({ title: 'Miami-Reise', personIds: [] });
    expect(read('Mia')).toMatchObject({ title: 'Mia', personIds: ['m'] });
  });
});
