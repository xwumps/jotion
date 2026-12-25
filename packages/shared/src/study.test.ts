import { describe, expect, it } from 'vitest';
import { planStudy, type StudyPlanOptions, type StudyTopic } from './contracts-study';

const topic = (title: string, size: StudyTopic['size'] = 2): StudyTopic => ({ title, size });
// 2027-01-04 ist ein Montag
const base: StudyPlanOptions = {
  from: '2027-01-04',
  exam: '2027-01-11',
  topics: [topic('A'), topic('B')],
  minutesPerDay: 60,
  weekdays: [1, 2, 3, 4, 5],
  reviewDays: 1,
};
const brief = (o: Partial<StudyPlanOptions>) =>
  planStudy({ ...base, ...o }).map(
    (e) => `${e.day.slice(8)} ${e.kind === 'review' ? 'W:' : ''}${e.topics.join('+')} ${e.minutes}`,
  );

describe('planStudy', () => {
  it('wechselt die Themen ab, statt sie am Stück zu lernen, und wiederholt am Ende alles', () => {
    expect(brief({})).toEqual(['04 A 60', '05 B 60', '06 A 60', '07 B 60', '08 W:A+B 60']);
  });
  it('lässt freie Wochentage und den Klausurtag aus', () => {
    const days = planStudy({ ...base, weekdays: [0, 6, 1] }).map((e) => e.day);
    expect(days).toEqual(['2027-01-04', '2027-01-09', '2027-01-10']);
  });
  it('große Themen kommen öfter dran, jedes mindestens einmal', () => {
    const plan = planStudy({
      ...base,
      exam: '2027-01-18',
      reviewDays: 0,
      topics: [topic('klein', 1), topic('groß', 3), topic('mittel', 2)],
    });
    const n = (x: string) => plan.filter((e) => e.topics[0] === x).length;
    expect(plan).toHaveLength(10);
    expect(n('groß')).toBeGreaterThan(n('mittel'));
    expect(n('mittel')).toBeGreaterThan(n('klein'));
    expect(plan.slice(0, 3).map((e) => e.topics[0])).toEqual(['klein', 'groß', 'mittel']);
  });
  it('mehr Themen als Tage: mehrere je Tag, Zeit nach Umfang, keines geht verloren', () => {
    const topics = [topic('A', 1), topic('B', 3), topic('C'), topic('D'), topic('E')];
    const plan = planStudy({ ...base, exam: '2027-01-07', topics, reviewDays: 1 });
    const learn = plan.filter((e) => e.kind === 'learn');
    expect(learn.map((e) => e.topics[0])).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(new Set(learn.map((e) => e.day))).toEqual(new Set(['2027-01-04', '2027-01-05']));
    expect(learn.map((e) => e.minutes)).toEqual([10, 30, 20, 30, 30]);
    expect(plan.at(-1)).toMatchObject({ kind: 'review', topics: ['A', 'B', 'C', 'D', 'E'] });
  });
  it('mehrere Wiederholungstage: erst Teile, zuletzt alles', () => {
    expect(brief({ reviewDays: 3 }).slice(-3)).toEqual(['06 W:A 60', '07 W:B 60', '08 W:A+B 60']);
    // Mehr Wiederholungstage als Themen
    expect(brief({ topics: [topic('A')], reviewDays: 3 }).slice(-3)).toEqual([
      '06 W:A 60',
      '07 W:A 60',
      '08 W:A 60',
    ]);
  });
  it('wenig Zeit: ein Tag bleibt zum Lernen, ohne Tage kein Plan', () => {
    expect(brief({ exam: '2027-01-05', reviewDays: 3 })).toEqual(['04 A 30', '04 B 30']);
    expect(brief({ exam: '2027-01-04' })).toEqual([]);
    expect(brief({ weekdays: [] })).toEqual([]);
    expect(brief({ topics: [topic(' ')] })).toEqual([]);
  });
  it('rechnet schon verplante Zeit ab und überspringt volle Tage', () => {
    expect(brief({ busy: { '2027-01-04': 30, '2027-01-05': 55 } })).toEqual([
      '04 A 30',
      '06 B 60',
      '07 A 60',
      '08 W:A+B 60',
    ]);
  });
  it('jede Aufteilung nutzt jeden Lerntag', () => {
    for (let n = 1; n <= 12; n++)
      for (let d = 1; d <= 12; d++) {
        const plan = planStudy({
          ...base,
          exam: `2027-02-${String(d + 1).padStart(2, '0')}`,
          from: '2027-02-01',
          weekdays: [0, 1, 2, 3, 4, 5, 6],
          reviewDays: 0,
          topics: Array.from({ length: n }, (_, i) => topic(`T${i}`, ((i % 3) + 1) as 1 | 2 | 3)),
        });
        expect(new Set(plan.map((e) => e.day)).size).toBe(d);
        expect(new Set(plan.flatMap((e) => e.topics)).size).toBe(n);
      }
  });
});
