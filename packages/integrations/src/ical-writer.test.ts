import { describe, expect, it } from 'vitest';
import { parseIcs } from './ical';
import { foldLine, writeIcs, type IcsEvent } from './ical-writer';

const event = (over: Partial<IcsEvent>): IcsEvent => ({
  uid: 'a@jotion',
  title: 'Termin',
  start: '2026-12-24T17:00:00.000Z',
  end: null,
  allDay: false,
  modified: '2026-12-20T08:00:00.000Z',
  ...over,
});
const ics = (...events: IcsEvent[]) => writeIcs({ name: 'Test', refreshMinutes: 15, events });
const unfold = (s: string) => s.replace(/\r\n /g, '');

describe('writeIcs', () => {
  it('schreibt Zeiten in UTC, ohne Ende eine Stunde', () => {
    const out = ics(event({}), event({ uid: 'b', end: '2026-12-24T18:30:00.000Z' }));
    expect(out).toContain('DTSTART:20261224T170000Z\r\nDTEND:20261224T180000Z\r\n');
    expect(out).toContain('DTEND:20261224T183000Z');
    expect(out).toContain('DTSTAMP:20261220T080000Z');
    expect(out.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:')).toBe(true);
    expect(out.endsWith('END:VCALENDAR\r\n')).toBe(true);
    // Nur CRLF als Zeilenende
    expect(out.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('ganztägig: reine Tage, das Ende zählt nicht mit', () => {
    const day = (end: string | null) => ics(event({ allDay: true, start: '2026-12-31', end }));
    expect(day(null)).toContain(
      'DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\nTRANSP:TRANSPARENT',
    );
    expect(day('2027-01-02')).toContain('DTEND;VALUE=DATE:20270103');
  });

  it('maskiert Sonderzeichen und lässt keine eigenen Zeilen einschleusen', () => {
    const out = unfold(
      ics(event({ title: 'A; B, C \\ D\r\nBEGIN:VALARM\u0007', description: 'x\ny' })),
    );
    expect(out).toContain('SUMMARY:A\\; B\\, C \\\\ D\\nBEGIN:VALARM \r\n');
    expect(out).toContain('DESCRIPTION:x\\ny\r\n');
    expect(out).not.toContain('\r\nBEGIN:VALARM');
  });

  it('faltet nach Oktetten und zerteilt keine Zeichen', () => {
    const title = 'Prüfung 🎄 '.repeat(30).trim();
    const out = ics(event({ title }));
    for (const line of out.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(out).not.toContain('\uFFFD');
    expect(unfold(out)).toContain(`SUMMARY:${title}\r\n`);
    expect(foldLine('x'.repeat(75))).toHaveLength(75);
    expect(foldLine('x'.repeat(76))).toBe(`${'x'.repeat(75)}\r\n x`);
  });

  it('abgesagt mit Status, und der eigene Leser versteht alles', () => {
    const out = ics(
      event({ title: 'Arzt; Zahn, oben', location: 'R 1', cancelled: true }),
      event({
        uid: 'b@jotion',
        title: 'Ferien',
        allDay: true,
        start: '2026-12-23',
        end: '2027-01-06',
      }),
    );
    expect(out).toContain('STATUS:CANCELLED');
    const records = parseIcs(out, {
      sourceKey: 't',
      timeZone: 'Europe/Berlin',
      now: Date.parse('2026-12-24T00:00:00Z'),
      options: {} as never,
    });
    expect(JSON.stringify(records)).toContain('Arzt; Zahn, oben');
    expect(JSON.stringify(records)).toContain('2026-12-23');
  });
});
