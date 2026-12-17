import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SafeHttpClient } from './safe-http';
import { ConnectorError, type ConnectorContext, type SourceOptions } from './sdk';
import { FakeUntis } from './testing/fake-untis';
import { LESSON_STATUS, parseUntisUrl, webuntisConnector } from './webuntis';

/** WebUntis-Connector gegen den Fake-Server (offizielle JSON-RPC-Schnittstelle). */

const http = new SafeHttpClient({ allowlist: ['127.0.0.1'], timeoutMs: 5000, maxBytes: 5_000_000 });
/** Montag, 9. November 2026, 13:00 Uhr in Berlin */
const NOW = Date.UTC(2026, 10, 9, 12, 0, 0);
let untis: FakeUntis;
let now = NOW;

beforeAll(async () => {
  untis = new FakeUntis();
  await untis.start();
});
afterAll(async () => {
  await untis.stop();
});

const LOGIN_URL = 'https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium#/basic/login';

function ctx(over: Partial<ConnectorContext> = {}): ConnectorContext {
  return {
    config: webuntisConnector.validateConfig({ loginUrl: LOGIN_URL, username: 'alex' }),
    secrets: { password: 'geheim' },
    http,
    timeZone: 'Europe/Berlin',
    now: () => now,
    endpoints: untis.endpoints,
    ...over,
  };
}
const lessonsOpts: SourceOptions = {
  expandRecurring: true,
  windowPastDays: 7,
  windowFutureDays: 35,
};

const te = (
  id: number,
  name: string,
  longname: string,
  org?: { orgid?: number; orgname?: string },
) => ({
  id,
  name,
  longname,
  ...org,
});
const su = (id: number, name: string) => ({ id, name });
const ro = (id: number, name: string, orgid?: number) => ({
  id,
  name,
  ...(orgid ? { orgid } : {}),
});

beforeEach(() => {
  now = NOW;
  untis.reset();
  untis.auth = { personType: 5, personId: 42, klasseId: 7 };
  untis.importTime = 1_700_000_000_000;
  untis.maxDate = null;
  untis.examTypes = null;
  untis.exams = {};
  untis.subjects = [
    { id: 1, name: 'M', longName: 'Mathematik', backColor: 'FF0000' },
    { id: 2, name: 'D', longName: 'Deutsch' },
    { id: 3, name: 'E', longName: 'Englisch' },
    { id: 9, name: 'CH', longName: 'Chemie' },
  ];
  const units = [
    { name: '1', startTime: 800, endTime: 845 },
    { name: '2', startTime: 845, endTime: 930 },
    { name: '3', startTime: 950, endTime: 1035 },
  ];
  untis.timegrid = [2, 3, 4, 5, 6].map((day) => ({ day, timeUnits: units }));
  untis.periods = [
    {
      id: 101,
      date: 20261110,
      startTime: 800,
      endTime: 845,
      su: [su(1, 'M')],
      te: [te(10, 'MUE', 'Müller')],
      ro: [ro(5, 'R101')],
      kl: [{ id: 7, name: '7a' }],
      lstype: 'ls',
    },
    {
      id: 102,
      date: 20261110,
      startTime: 845,
      endTime: 930,
      su: [su(1, 'M')],
      te: [te(10, 'MUE', 'Müller')],
      ro: [ro(5, 'R101')],
    },
    {
      id: 103,
      date: 20261110,
      startTime: 950,
      endTime: 1035,
      su: [su(2, 'D')],
      te: [te(11, 'KLE', 'Klein')],
      ro: [ro(5, 'R101')],
      code: 'cancelled',
      info: 'Lehrkraft krank',
    },
    {
      id: 104,
      date: 20261111,
      startTime: 800,
      endTime: 845,
      su: [su(3, 'E')],
      te: [te(12, 'WEB', 'Weber', { orgid: 11, orgname: 'Klein' })],
      ro: [ro(5, 'R101')],
      substText: 'Aufgaben S. 12',
    },
    {
      id: 105,
      date: 20261111,
      startTime: 845,
      endTime: 930,
      su: [su(1, 'M')],
      te: [te(10, 'MUE', 'Müller')],
      ro: [ro(6, 'R202', 5)],
    },
    // Sprechstunde: kein Unterricht
    {
      id: 106,
      date: 20261112,
      startTime: 800,
      endTime: 845,
      lstype: 'oh',
      te: [te(10, 'MUE', 'Müller')],
    },
    {
      id: 107,
      date: 20261112,
      startTime: 950,
      endTime: 1035,
      su: [su(3, 'E')],
      te: [te(12, 'WEB', 'Weber')],
      code: 'irregular',
    },
    // Zwei Gruppen zur selben Zeit im selben Fach
    {
      id: 108,
      date: 20261113,
      startTime: 800,
      endTime: 845,
      su: [su(1, 'M')],
      te: [te(10, 'MUE', 'Müller')],
    },
    {
      id: 109,
      date: 20261113,
      startTime: 800,
      endTime: 845,
      su: [su(1, 'M')],
      te: [te(13, 'HOF', 'Hofmann')],
    },
  ];
  untis.holidays = [
    { id: 1, name: 'Weih', longName: 'Weihnachtsferien', startDate: 20261221, endDate: 20270106 },
    { id: 2, name: 'BT', longName: 'Brückentag', startDate: 20261113, endDate: 20261113 },
  ];
});

describe('Adresse der Anmeldeseite', () => {
  it('liest Server und Schule, auch aus dem Teil nach #', () => {
    expect(parseUntisUrl(LOGIN_URL)).toEqual({
      server: 'beispiel.webuntis.com',
      school: 'beispiel-gymnasium',
    });
    expect(
      parseUntisUrl('beispiel.webuntis.com/WebUntis/#/basic/login?school=Beispiel%20Schule'),
    ).toEqual({ server: 'beispiel.webuntis.com', school: 'Beispiel Schule' });
    expect(() => parseUntisUrl('https://beispiel.webuntis.com/WebUntis/')).toThrow(/Schule/);
    expect(() => parseUntisUrl('http://beispiel.webuntis.com/?school=x')).toThrow(/https/);
    expect(() => parseUntisUrl('')).toThrow(ConnectorError);
    expect(webuntisConnector.validateConfig({ loginUrl: LOGIN_URL, username: ' alex ' })).toEqual({
      loginUrl: 'https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium',
      username: 'alex',
    });
    expect(() => webuntisConnector.validateConfig({ loginUrl: LOGIN_URL })).toThrow(/Benutzername/);
  });
});

describe('Anmeldung und Quellen', () => {
  it('findet Fächer, Stundenplan und Ferien; meldet sich wieder ab', async () => {
    const r = await webuntisConnector.testConnection(ctx());
    expect(r.accountLabel).toBe('alex (beispiel-gymnasium, 2026/2027)');
    expect(r.sources.map((s) => s.remoteId)).toEqual(['subjects', 'lessons', 'holidays']);
    expect(r.sources.find((s) => s.remoteId === 'lessons')!.options).toEqual({
      windowPastDays: 7,
      windowFutureDays: 35,
    });
    expect(untis.calls[0]).toBe('authenticate');
    expect(untis.calls.at(-1)).toBe('logout');
    expect(untis.sessions.size).toBe(0);
  });

  it('bietet Klausuren nur an, wenn die Schule sie freigibt', async () => {
    untis.examTypes = [{ id: 1, name: 'KA', longName: 'Klassenarbeit' }];
    const r = await webuntisConnector.testConnection(ctx());
    expect(r.sources.map((s) => s.remoteId)).toContain('exams');
    expect(r.capabilities).toEqual({ exams: true });
  });

  it('falsches Passwort ist ein Anmeldefehler, falsche Schule ein Konfigurationsfehler', async () => {
    const bad = webuntisConnector.testConnection(ctx({ secrets: { password: 'falsch' } }));
    await expect(bad).rejects.toMatchObject({ code: 'auth' });
    const school = webuntisConnector.testConnection(
      ctx({
        config: webuntisConnector.validateConfig({
          loginUrl: 'https://beispiel.webuntis.com/WebUntis/?school=andere',
          username: 'alex',
        }),
      }),
    );
    await expect(school).rejects.toMatchObject({ code: 'config' });
    await expect(webuntisConnector.testConnection(ctx({ secrets: {} }))).rejects.toMatchObject({
      code: 'auth',
    });
  });

  it('Konto ohne eigenen Stundenplan wird erklärt', async () => {
    untis.auth = { personType: 12, personId: 3 };
    await expect(webuntisConnector.testConnection(ctx())).rejects.toThrow(
      /Schüler- oder Klassenkonto/,
    );
    expect(untis.sessions.size).toBe(0);
  });
});

describe('Stundenplan', () => {
  it('Stunden mit Entfall, Vertretung, Raumänderung, Zusatzstunde und Stundennummer', async () => {
    const r = await webuntisConnector.pull(
      ctx(),
      { remoteId: 'lessons', options: lessonsOpts },
      null,
    );
    expect(r.complete).toBe(true);
    expect(r.windowStart).toBe('2026-11-02T00:00:00.000Z');
    // Sprechstunde ausgelassen
    expect(r.records).toHaveLength(8);
    const by = (id: string) => r.records.find((x) => x.externalId === id)!.fields;
    const first = by('2026-11-10T08:00|M');
    expect(first).toMatchObject({
      title: 'Mathematik',
      subject: 'M',
      period: 1,
      periodEnd: 1,
      teachers: ['Müller'],
      teacherShort: ['MUE'],
      rooms: ['R101'],
      classes: ['7a'],
      status: LESSON_STATUS.normal,
      cancelled: false,
    });
    // 08:00 in Berlin (Winterzeit) ist 07:00 UTC
    expect(first.date).toEqual({
      start: '2026-11-10T07:00:00.000Z',
      end: '2026-11-10T07:45:00.000Z',
      hasTime: true,
    });
    expect(by('2026-11-10T09:50|D')).toMatchObject({
      status: LESSON_STATUS.cancelled,
      cancelled: true,
      period: 3,
      info: 'Lehrkraft krank',
    });
    expect(by('2026-11-11T08:00|E')).toMatchObject({
      status: LESSON_STATUS.substitution,
      teachers: ['Weber'],
      originalTeachers: ['Klein'],
      substitutionText: 'Aufgaben S. 12',
    });
    expect(by('2026-11-11T08:45|M')).toMatchObject({
      status: LESSON_STATUS.roomChange,
      rooms: ['R202'],
      originalRooms: ['R101'],
    });
    expect(by('2026-11-12T09:50|E')).toMatchObject({ status: LESSON_STATUS.additional });
    // Zwei Gruppen: eindeutige IDs
    expect(r.records.map((x) => x.externalId)).toContain('2026-11-13T08:00|M~2');
    expect(new Set(r.records.map((x) => x.externalId)).size).toBe(8);
    // 43 Tage in zwei Abschnitten, Abfrage für den eigenen Schüler
    expect(untis.timetableRequests).toHaveLength(2);
    expect(untis.timetableRequests[0]).toMatchObject({
      element: { id: 42, type: 5 },
      startDate: 20261102,
      endDate: 20261129,
      showSubstText: true,
    });
    expect(untis.timetableRequests[1]).toMatchObject({ startDate: 20261130, endDate: 20261214 });
    expect(untis.sessions.size).toBe(0);
  });

  it('ohne neuen Import der Schule bleibt es 30 Minuten bei einer kleinen Anfrage', async () => {
    const c = ctx();
    const first = await webuntisConnector.pull(
      c,
      { remoteId: 'lessons', options: lessonsOpts },
      null,
    );
    untis.reset();
    now = NOW + 10 * 60_000;
    const second = await webuntisConnector.pull(
      c,
      { remoteId: 'lessons', options: lessonsOpts },
      first.cursor,
    );
    expect(second).toMatchObject({ records: [], complete: false, cursor: first.cursor });
    expect(untis.calls).toEqual(['authenticate', 'getLatestImportTime', 'logout']);
    // Neuer Import: vollständig laden
    untis.importTime++;
    untis.reset();
    const third = await webuntisConnector.pull(
      c,
      { remoteId: 'lessons', options: lessonsOpts },
      first.cursor,
    );
    expect(third.records).toHaveLength(8);
    // Nach 30 Minuten auch ohne neuen Import
    now = NOW + 41 * 60_000;
    const fourth = await webuntisConnector.pull(
      c,
      { remoteId: 'lessons', options: lessonsOpts },
      third.cursor,
    );
    expect(fourth.records).toHaveLength(8);
  });

  it('Zeitraum, den die Schule nicht zeigt, wird übersprungen', async () => {
    untis.maxDate = 20261129;
    const r = await webuntisConnector.pull(
      ctx(),
      { remoteId: 'lessons', options: lessonsOpts },
      null,
    );
    expect(r.records).toHaveLength(8);
    expect(untis.sessions.size).toBe(0);
  });

  it('Fächer aus dem eigenen Plan mit Lehrkraft und Farbe, nie gelöscht', async () => {
    const r = await webuntisConnector.pull(
      ctx(),
      { remoteId: 'subjects', options: lessonsOpts },
      null,
    );
    expect(r.complete).toBe(false);
    expect(r.records.map((x) => x.externalId)).toEqual(['D', 'E', 'M']);
    const m = r.records.find((x) => x.externalId === 'M')!.fields;
    expect(m).toMatchObject({
      title: 'Mathematik',
      shortName: 'M',
      longName: 'Mathematik',
      color: '#ff0000',
    });
    expect(m.teachers).toEqual(['Müller', 'Hofmann']);
    // Bei Vertretung zählt die ursprüngliche Lehrkraft (Klein), nicht die vertretende
    expect(r.records.find((x) => x.externalId === 'E')!.fields.teachers).toEqual([
      'Klein',
      'Weber',
    ]);
    // Nur ausgefallen: Fach trotzdem da, Lehrkraft aus der ausgefallenen Stunde
    expect(r.records.find((x) => x.externalId === 'D')!.fields.teachers).toEqual(['Klein']);
  });

  it('Ferien und freie Tage als ganztägige Zeiträume', async () => {
    const r = await webuntisConnector.pull(
      ctx(),
      { remoteId: 'holidays', options: lessonsOpts },
      null,
    );
    expect(r.complete).toBe(true);
    expect(r.records.map((x) => x.fields)).toEqual([
      {
        title: 'Weihnachtsferien',
        date: { start: '2026-12-21', end: '2027-01-06', hasTime: false },
        shortName: 'Weih',
      },
      {
        title: 'Brückentag',
        date: { start: '2026-11-13', end: null, hasTime: false },
        shortName: 'BT',
      },
    ]);
  });

  it('Klausuren je Art, falls freigegeben; sonst eine klare Meldung', async () => {
    const opts = { ...lessonsOpts, windowPastDays: 30, windowFutureDays: 180 };
    await expect(
      webuntisConnector.pull(ctx(), { remoteId: 'exams', options: opts }, null),
    ).rejects.toThrow(/nicht freigegeben/);
    untis.examTypes = [
      { id: 1, name: 'KA', longName: 'Klassenarbeit' },
      { id: 2, name: 'T', longName: 'Test' },
    ];
    untis.exams = {
      1: [{ id: 5, subject: 1, date: 20261120, startTime: 800, endTime: 930, text: 'Kapitel 3' }],
      2: [{ id: 6, subject: 3, date: 20261124, startTime: 950, endTime: 1035 }],
    };
    const r = await webuntisConnector.pull(ctx(), { remoteId: 'exams', options: opts }, null);
    expect(r.records.map((x) => [x.externalId, x.fields.title, x.fields.subject])).toEqual([
      ['2026-11-20T08:00|M|KA', 'Mathematik: Klassenarbeit', 'M'],
      ['2026-11-24T09:50|E|T', 'Englisch: Test', 'E'],
    ]);
    expect(r.records[0]!.fields).toMatchObject({
      examType: 'Klassenarbeit',
      description: 'Kapitel 3',
      date: { start: '2026-11-20T07:00:00.000Z', end: '2026-11-20T08:30:00.000Z', hasTime: true },
    });
  });
});
