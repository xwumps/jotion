import { describe, expect, it } from 'vitest';
import { parseQuickTask, splitQuickTasks, type QuickTaskContext } from './quick-task';

/** Donnerstag, 24. Dezember 2026, 15:00 Uhr */
const NOW: QuickTaskContext = { today: '2026-12-24', nowMinutes: 15 * 60 };
const parse = (line: string, over: Partial<QuickTaskContext> = {}) =>
  parseQuickTask(line, { ...NOW, ...over });
/** Kurzform: [Titel, Tag, Uhrzeit, Ende] */
const short = (line: string) => {
  const r = parse(line);
  return [r.title, r.day, r.time, r.endTime].filter((x) => x !== null);
};

describe('parseQuickTask', () => {
  it('zerlegt das Beispiel vollständig', () => {
    expect(parse('Mathe S. 12 lernen morgen 18 Uhr #schule !hoch')).toEqual({
      title: 'Mathe S. 12 lernen',
      day: '2026-12-25',
      time: '18:00',
      endTime: null,
      tags: ['schule'],
      priority: 'high',
    });
  });

  it.each([
    ['Müll heute', 'Müll', '2026-12-24'],
    ['Müll today', 'Müll', '2026-12-24'],
    ['Müll MORGEN', 'Müll', '2026-12-25'],
    ['Morgen Müll', 'Müll', '2026-12-25'],
    ['call Sam tomorrow', 'call Sam', '2026-12-25'],
    ['Müll übermorgen', 'Müll', '2026-12-26'],
    ['call the day after tomorrow', 'call', '2026-12-26'],
    ['Test Montag', 'Test', '2026-12-28'],
    ['Test am Montag', 'Test', '2026-12-28'],
    ['Test bis Freitag', 'Test', '2026-12-25'],
    ['Test bis zum Freitag', 'Test', '2026-12-25'],
    // Heute ist Donnerstag: "Donnerstag" ist der nächste
    ['Test Donnerstag', 'Test', '2026-12-31'],
    ['Test diesen Donnerstag', 'Test', '2026-12-24'],
    ['Test kommenden Samstag', 'Test', '2026-12-26'],
    ['Test nächsten Freitag', 'Test', '2027-01-01'],
    ['Test next monday', 'Test', '2026-12-28'],
    ['Test nächste Woche Mittwoch', 'Test', '2026-12-30'],
    ['Test Mittwoch nächste Woche', 'Test', '2026-12-30'],
    ['report by friday', 'report', '2026-12-25'],
    ['Test in 3 Tagen', 'Test', '2026-12-27'],
    ['Test in drei Tagen', 'Test', '2026-12-27'],
    ['Test in einer Woche', 'Test', '2026-12-31'],
    ['Test in 2 weeks', 'Test', '2027-01-07'],
    ['Test in a month', 'Test', '2027-01-24'],
    ['Test in 2 Monaten', 'Test', '2027-02-24'],
    ['Test nächste Woche', 'Test', '2026-12-28'],
    ['Test übernächste Woche', 'Test', '2027-01-04'],
    ['Test next month', 'Test', '2027-01-01'],
    ['Test am Wochenende', 'Test', '2026-12-26'],
    ['Test this weekend', 'Test', '2026-12-26'],
    ['Test nächstes Wochenende', 'Test', '2027-01-02'],
    ['Geschenke 24.12.', 'Geschenke', '2026-12-24'],
    ['Geschenke am 24.12', 'Geschenke', '2026-12-24'],
    ['Geschenke 23.12.', 'Geschenke', '2027-12-23'],
    ['Geschenke 24.12.2027', 'Geschenke', '2027-12-24'],
    ['Geschenke 3.1.27', 'Geschenke', '2027-01-03'],
    ['Geschenke bis zum 3. 1.', 'Geschenke', '2027-01-03'],
    ['Geschenke am Freitag, 8.1.', 'Geschenke', '2027-01-08'],
    ['Geschenke am Freitag, den 8. Januar', 'Geschenke', '2027-01-08'],
    ['Geschenke 3. März', 'Geschenke', '2027-03-03'],
    ['Geschenke 3. März 2028', 'Geschenke', '2028-03-03'],
    ['gifts on March 3rd', 'gifts', '2027-03-03'],
    ['gifts Jan 5, 2028', 'gifts', '2028-01-05'],
    ['gifts 5th of January', 'gifts', '2027-01-05'],
    ['Feier 29.2.', 'Feier', '2028-02-29'],
    ['Abgabe 2027-02-01', 'Abgabe', '2027-02-01'],
    ['Test am Mo', 'Test', '2026-12-28'],
    ['Test Di', 'Test', '2026-12-29'],
    ['Hausaufgaben für morgen machen', 'Hausaufgaben machen', '2026-12-25'],
  ])('Datum: %s', (line, title, day) => {
    expect(short(line)).toEqual([title, day]);
  });

  it.each([
    ['Arzt morgen um 7', 'Arzt', '2026-12-25', '07:00'],
    ['Arzt morgen um 7 Uhr', 'Arzt', '2026-12-25', '07:00'],
    ['Arzt morgen 7:30', 'Arzt', '2026-12-25', '07:30'],
    ['Arzt morgen 7.30 Uhr', 'Arzt', '2026-12-25', '07:30'],
    ['Arzt morgen 7 Uhr 30', 'Arzt', '2026-12-25', '07:30'],
    ['Arzt 24.12. 18:30', 'Arzt', '2026-12-24', '18:30'],
    ['Arzt 24.12.2026 18:30', 'Arzt', '2026-12-24', '18:30'],
    ['Arzt 24.12. 18 Uhr', 'Arzt', '2026-12-24', '18:00'],
    ['dentist tomorrow at 7pm', 'dentist', '2026-12-25', '19:00'],
    ['dentist tomorrow 7:15 am', 'dentist', '2026-12-25', '07:15'],
    ['dentist tomorrow at 12am', 'dentist', '2026-12-25', '00:00'],
    ['dentist tomorrow at noon', 'dentist', '2026-12-25', '12:00'],
    ['Arzt morgen halb 8', 'Arzt', '2026-12-25', '07:30'],
    ['Arzt morgen viertel vor 8', 'Arzt', '2026-12-25', '07:45'],
    ['call tomorrow half past 7', 'call', '2026-12-25', '07:30'],
    ['Arzt Mo 18 Uhr', 'Arzt', '2026-12-28', '18:00'],
    ['Arzt Do 8:00', 'Arzt', '2026-12-31', '08:00'],
    // Tageszeiten
    ['Sport morgen früh', 'Sport', '2026-12-25', '08:00'],
    ['Sport heute Abend', 'Sport', '2026-12-24', '19:00'],
    ['Sport heute Abend um 8', 'Sport', '2026-12-24', '20:00'],
    ['Sport Montagabend', 'Sport', '2026-12-28', '19:00'],
    ['Sport Freitag Nachmittag', 'Sport', '2026-12-25', '15:00'],
    ['gym tonight', 'gym', '2026-12-24', '19:00'],
    ['gym tomorrow morning', 'gym', '2026-12-25', '08:00'],
    ['gym tomorrow in the evening', 'gym', '2026-12-25', '19:00'],
    // Ohne Tag: heute, oder morgen, wenn die Zeit schon vorbei ist (es ist 15 Uhr)
    ['Anruf um 18 Uhr', 'Anruf', '2026-12-24', '18:00'],
    ['Anruf um 7', 'Anruf', '2026-12-25', '07:00'],
    ['Pizza in 30 Minuten', 'Pizza', '2026-12-24', '15:30'],
    ['Pizza in 10 hours', 'Pizza', '2026-12-25', '01:00'],
  ])('Uhrzeit: %s', (line, title, day, time) => {
    expect(short(line)).toEqual([title, day, time]);
  });

  it.each([
    ['Training morgen 18-20 Uhr', '18:00', '20:00'],
    ['Training morgen von 14 bis 16 Uhr', '14:00', '16:00'],
    ['Training morgen 14:15 – 15:45', '14:15', '15:45'],
    ['Training tomorrow 2-4pm', '14:00', '16:00'],
    ['Training tomorrow 11-1pm', '11:00', '13:00'],
    ['Training tomorrow from 9am to 11am', '09:00', '11:00'],
  ])('Zeitraum: %s', (line, from, to) => {
    expect(short(line)).toEqual(['Training', '2026-12-25', from, to]);
  });

  it.each([
    'Mathe S. 12 lernen',
    'S. 12-14 lesen',
    'Aufgabe 3.2.1',
    'Update auf 1.3.13',
    'Kapitel 45.13. lesen',
    'Do it yourself',
    'So einfach geht das',
    'Montage planen',
    'Sonntagsbraten',
    'Preis um 7 Euro senken',
    'Preis um 7,5 senken',
    'sit in the sun',
    'C# lernen',
    'Achtung!',
    'Raum 12:3 frei',
    'Übermorgenland',
    'Marathon planen',
  ])('lässt stehen: %s', (line) => {
    expect(parse(line)).toMatchObject({
      title: line,
      day: null,
      time: null,
      tags: [],
      priority: null,
    });
  });

  it('Priorität und Tags in allen Schreibweisen', () => {
    const p = (line: string) => parse(line).priority;
    expect(['a !hoch', 'a !high', 'a !!', 'a !!!', 'a !1', 'a !wichtig'].map(p)).toEqual(
      Array(6).fill('high'),
    );
    expect(['a !mittel', 'a !medium', 'a !2'].map(p)).toEqual(Array(3).fill('medium'));
    expect(['a !niedrig', 'a !low', 'a !3'].map(p)).toEqual(Array(3).fill('low'));
    expect(parse('#Schule Vokabeln #englisch #schule !!')).toMatchObject({
      title: 'Vokabeln',
      tags: ['Schule', 'englisch'],
    });
    expect(parse('Treffen #team-a, danach Essen')).toMatchObject({
      title: 'Treffen, danach Essen',
      tags: ['team-a'],
    });
  });

  it('nimmt nur die erste Datumsangabe', () => {
    expect(short('Montag absagen und Dienstag planen')).toEqual([
      'absagen und Dienstag planen',
      '2026-12-28',
    ]);
  });

  it('Vorgabe für den Tag und ausgeschaltete Teile', () => {
    expect(parse('Lesen', { defaultDay: '2026-12-30' }).day).toBe('2026-12-30');
    expect(parse('Lesen 7 Uhr', { defaultDay: '2026-12-30' })).toMatchObject({
      day: '2026-12-30',
      time: '07:00',
    });
    expect(parse('Lesen heute', { defaultDay: '2026-12-30' }).day).toBe('2026-12-24');
    expect(parse('Film "Morgen" #tipp !hoch', { ignore: ['date', 'tags', 'priority'] })).toEqual({
      title: 'Film "Morgen" #tipp !hoch',
      day: null,
      time: null,
      endTime: null,
      tags: [],
      priority: null,
    });
  });

  it('behält einen Titel, auch wenn nur ein Datum da steht', () => {
    expect(short('morgen 18 Uhr')).toEqual(['morgen 18 Uhr', '2026-12-25', '18:00']);
  });
});

describe('splitQuickTasks', () => {
  it('eine Aufgabe je Zeile, ohne Listenzeichen', () => {
    expect(
      splitQuickTasks(
        '- Milch\n* Brot\r\n\n• Eier\n- [ ] Tee\n[x] Saft\n1. Käse\n2) Obst\n24.12. Baum',
      ),
    ).toEqual(['Milch', 'Brot', 'Eier', 'Tee', 'Saft', 'Käse', 'Obst', '24.12. Baum']);
  });
});
