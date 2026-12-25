import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient } from '@jotion/db';
import { FakeUntis } from '@jotion/integrations/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Client, addMember, createTestApp, resetState, setupOwner } from './helpers';

/**
 * WebUntis über die API: Verbindung testen und anlegen, Ziel-Datenbanken für Fächer und Stunden,
 * Stunden per Relation mit ihrem Fach verknüpft, Entfall und Vertretung kommen beim nächsten Lauf an.
 */
let app: NestFastifyApplication;
let prisma: PrismaClient;
let owner: Client;
let ws: string;
let untis: FakeUntis;

const LOGIN_URL = 'https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium';

beforeAll(async () => {
  untis = new FakeUntis();
  await untis.start();
  process.env.JOTION_SSRF_ALLOWLIST = '127.0.0.1';
  process.env.JOTION_INTEGRATION_ENDPOINTS = JSON.stringify(untis.endpoints);
  ({ app, db: prisma } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
  await untis?.stop();
  delete process.env.JOTION_INTEGRATION_ENDPOINTS;
});

/** Tag relativ zu heute als Untis-Datum (YYYYMMDD) */
const day = (offset: number) =>
  Number(new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10).replace(/-/g, ''));

beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  untis.reset();
  untis.subjects = [
    { id: 1, name: 'M', longName: 'Mathematik' },
    { id: 2, name: 'D', longName: 'Deutsch' },
  ];
  untis.timegrid = [1, 2, 3, 4, 5, 6, 7].map((d) => ({
    day: d,
    timeUnits: [
      { name: '1', startTime: 800, endTime: 845 },
      { name: '2', startTime: 845, endTime: 930 },
    ],
  }));
  untis.periods = [
    {
      id: 1,
      date: day(1),
      startTime: 800,
      endTime: 845,
      su: [{ id: 1, name: 'M' }],
      te: [{ id: 10, name: 'MUE', longname: 'Müller' }],
      ro: [{ id: 5, name: 'R101' }],
    },
    {
      id: 2,
      date: day(1),
      startTime: 845,
      endTime: 930,
      su: [{ id: 2, name: 'D' }],
      te: [{ id: 11, name: 'KLE', longname: 'Klein' }],
      ro: [{ id: 5, name: 'R101' }],
    },
  ];
  untis.holidays = [];
  untis.examTypes = null;
});

const base = () => `/api/workspaces/${ws}/integrations`;

async function rows(databaseId: string) {
  const r = await owner.post(`/api/databases/${databaseId}/query`, { limit: 200 });
  expect(r.status).toBe(200);
  return r.body.rows as { id: string; title: string; values: Record<string, unknown> }[];
}
async function database(id: string) {
  return (await owner.get(`/api/databases/${id}`)).body as {
    properties: {
      id: string;
      name: string;
      type: string;
      config: { options?: { id: string; name: string }[] };
    }[];
  };
}

describe('WebUntis', () => {
  it('verbindet, legt Fächer und Stunden an und hält Entfall und Vertretung aktuell', async () => {
    const bad = await owner.post(`${base()}/test`, {
      type: 'webuntis',
      config: { loginUrl: LOGIN_URL, username: 'alex' },
      secrets: { password: 'falsch' },
    });
    expect(bad.body).toMatchObject({ ok: false, error: { code: 'auth' } });
    const noSchool = await owner.post(`${base()}/test`, {
      type: 'webuntis',
      config: { loginUrl: 'https://beispiel.webuntis.com/WebUntis/', username: 'alex' },
      secrets: { password: 'geheim' },
    });
    expect(noSchool.status).toBe(422);
    expect(noSchool.body.error.message).toMatch(/school=/);

    const created = await owner.post(base(), {
      type: 'webuntis',
      name: 'Schule',
      config: { loginUrl: `${LOGIN_URL}#/basic/login`, username: 'alex' },
      secrets: { password: 'geheim' },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const conn = created.body as {
      id: string;
      config: Record<string, unknown>;
      sources: {
        id: string;
        remoteId: string;
        kinds: string[];
        options: Record<string, unknown>;
      }[];
    };
    expect(conn.config).toMatchObject({ loginUrl: LOGIN_URL, username: 'alex' });
    expect(JSON.stringify(conn)).not.toContain('geheim');
    expect(conn.sources.map((s) => [s.remoteId, s.kinds])).toEqual([
      ['subjects', ['subject']],
      ['lessons', ['lesson']],
      ['holidays', ['event']],
    ]);
    const source = (id: string) => conn.sources.find((s) => s.remoteId === id)!;
    expect(source('lessons').options).toMatchObject({ windowPastDays: 7, windowFutureDays: 35 });

    const target = async (remoteId: string, title: string) => {
      const r = await owner.post(`${base()}/${conn.id}/sources/${source(remoteId).id}/database`, {
        title,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body as { targetDatabaseId: string; mapping: { fields: object[] } };
    };
    const subjects = await target('subjects', 'Fächer');
    const lessons = await target('lessons', 'Stunden');
    const lessonDb = await database(lessons.targetDatabaseId);
    expect(lessonDb.properties.map((p) => p.name)).toEqual(
      expect.arrayContaining(['Zeit', 'Stunde', 'Fach', 'Status', 'Lehrkraft', 'Raum']),
    );
    const status = lessonDb.properties.find((p) => p.name === 'Status')!;
    expect(status.config.options!.map((o) => o.name)).toEqual([
      'Normal',
      'Entfall',
      'Vertretung',
      'Raumänderung',
      'Zusatzstunde',
      'Prüfung',
    ]);

    // Relation Stunde → Fach über das Kürzel
    const rel = await owner.post(`/api/databases/${lessons.targetDatabaseId}/properties`, {
      name: 'Fach-Seite',
      type: 'relation',
      config: { targetDatabaseId: subjects.targetDatabaseId, twoWay: true, reverseName: 'Stunden' },
    });
    expect(rel.status).toBe(201);
    const mapped = await owner.patch(`${base()}/${conn.id}/sources/${source('lessons').id}`, {
      mapping: {
        fields: [
          ...lessons.mapping.fields,
          {
            source: 'subject',
            target: rel.body.id,
            ownership: 'remote',
            relationSource: 'subjects',
          },
        ],
        descriptionToContent: true,
        syncStatusPropertyId: lessonDb.properties.find((p) => p.name === 'Sync-Status')!.id,
      },
    });
    expect(mapped.status, JSON.stringify(mapped.body)).toBe(200);

    const run = await owner.post(`${base()}/${conn.id}/sync`);
    expect(run.body.run).toMatchObject({ status: 'succeeded', stats: { created: 4, errors: 0 } });
    // Nach dem Lauf keine offene Sitzung
    expect(untis.sessions.size).toBe(0);

    const subjectRows = await rows(subjects.targetDatabaseId);
    expect(subjectRows.map((r) => r.title).sort()).toEqual(['Deutsch', 'Mathematik']);
    const mathe = subjectRows.find((r) => r.title === 'Mathematik')!;
    const prop = (name: string) => lessonDb.properties.find((p) => p.name === name)!;
    const option = (name: string) => status.config.options!.find((o) => o.name === name)!.id;
    let lessonRows = await rows(lessons.targetDatabaseId);
    expect(lessonRows).toHaveLength(2);
    const first = lessonRows.find((r) => r.title === 'Mathematik')!;
    expect(first.values).toMatchObject({
      [prop('Stunde').id]: 1,
      [prop('Lehrkraft').id]: 'Müller',
      [prop('Raum').id]: 'R101',
      [prop('Status').id]: option('Normal'),
      [rel.body.id]: [mathe.id],
    });

    // Mathe fällt aus, Deutsch wird vertreten (neuer Import der Schule)
    untis.periods[0]!.code = 'cancelled';
    untis.periods[1]!.te = [
      { id: 12, name: 'WEB', longname: 'Weber', orgid: 11, orgname: 'Klein' },
    ];
    untis.importTime++;
    const again = await owner.post(`${base()}/${conn.id}/sync`);
    expect(again.body.run).toMatchObject({ status: 'succeeded', stats: { updated: 2 } });
    lessonRows = await rows(lessons.targetDatabaseId);
    expect(lessonRows.find((r) => r.title === 'Mathematik')!.values[prop('Status').id]).toBe(
      option('Entfall'),
    );
    const deutsch = lessonRows.find((r) => r.title === 'Deutsch')!;
    expect(deutsch.values[prop('Status').id]).toBe(option('Vertretung'));
    expect(deutsch.values[prop('Lehrkraft').id]).toBe('Weber');
    expect(deutsch.values[prop('Statt Lehrkraft').id]).toBe('Klein');

    // Passwort ist verschlüsselt gespeichert
    const stored = await prisma.integrationConnection.findUniqueOrThrow({ where: { id: conn.id } });
    expect(stored.secrets).toMatch(/^v1:/);
    expect(stored.secrets).not.toContain('geheim');
  });
});

describe('WebUntis: Bereich Schule', () => {
  async function connect(client: Client = owner) {
    const created = await client.post(base(), {
      type: 'webuntis',
      name: 'Schule',
      config: { loginUrl: LOGIN_URL, username: 'alex' },
      secrets: { password: 'geheim' },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    return created.body as {
      id: string;
      sources: { remoteId: string; targetDatabaseId: string }[];
    };
  }
  const propOf = (db: Awaited<ReturnType<typeof database>>, name: string) =>
    db.properties.find((p) => p.name === name)!;

  it('legt sechs verknüpfte Datenbanken an und verbindet die Quellen', async () => {
    untis.holidays = [
      { id: 1, name: 'HF', longName: 'Herbstferien', startDate: day(10), endDate: day(20) },
    ];
    untis.examTypes = [{ id: 1, name: 'KA', longName: 'Klassenarbeit' }];
    untis.exams = {
      1: [{ id: 5, subject: 1, date: day(3), startTime: 800, endTime: 930, text: 'Kapitel 3' }],
    };
    const conn = await connect();

    const r = await owner.post(`${base()}/${conn.id}/school`, {});
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const setup = r.body as {
      pageId: string;
      databases: Record<string, string>;
      connectedSources: string[];
    };
    expect(setup.connectedSources).toEqual(['subjects', 'lessons', 'holidays', 'exams']);
    expect(Object.keys(setup.databases).sort()).toEqual(
      ['exams', 'grades', 'holidays', 'homework', 'lessons', 'subjects'].sort(),
    );
    const page = await owner.get(`/api/pages/${setup.pageId}`);
    expect(page.body.title ?? page.body.page?.title).toBe('Schule');

    // Quellen zeigen auf ihre Datenbanken und sind aktiv
    const after = (await owner.get(`${base()}/${conn.id}`)).body as {
      sources: { remoteId: string; targetDatabaseId: string; enabled: boolean }[];
    };
    for (const s of after.sources) {
      expect(s.enabled).toBe(true);
      expect(s.targetDatabaseId).toBe(setup.databases[s.remoteId]);
    }

    // Der erste Abgleich ist gelaufen: Stunden hängen an ihrem Fach
    const subjectDb = await database(setup.databases.subjects!);
    const lessonDb = await database(setup.databases.lessons!);
    const examDb = await database(setup.databases.exams!);
    const gradeDb = await database(setup.databases.grades!);
    const subjectRows = await rows(setup.databases.subjects!);
    expect(subjectRows.map((x) => x.title).sort()).toEqual(['Deutsch', 'Mathematik']);
    const mathe = subjectRows.find((x) => x.title === 'Mathematik')!;
    expect(mathe.values[propOf(subjectDb, 'Kürzel').id]).toBe('M');
    const lessonRows = await rows(setup.databases.lessons!);
    expect(lessonRows).toHaveLength(2);
    const mLesson = lessonRows.find((x) => x.title === 'Mathematik')!;
    expect(mLesson.values[propOf(lessonDb, 'Fach').id]).toEqual([mathe.id]);
    expect(mLesson.values[propOf(lessonDb, 'Raum').id]).toBe('R101');
    const status = propOf(lessonDb, 'Status');
    expect(status.config.options!.map((o) => o.name)).toEqual([
      'Normal',
      'Entfall',
      'Vertretung',
      'Raumänderung',
      'Zusatzstunde',
      'Prüfung',
    ]);
    expect(mLesson.values[status.id]).toBe(
      status.config.options!.find((o) => o.name === 'Normal')!.id,
    );
    // Gegenspalte im Fach
    const matheAgain = (await rows(setup.databases.subjects!)).find((x) => x.id === mathe.id)!;
    expect(matheAgain.values[propOf(subjectDb, 'Stunden').id]).toEqual([mLesson.id]);

    // Ferien und Klausuren
    const holidays = await rows(setup.databases.holidays!);
    expect(holidays.map((x) => x.title)).toEqual(['Herbstferien']);
    const exams = await rows(setup.databases.exams!);
    expect(exams).toHaveLength(1);
    expect(exams[0]!.values[propOf(examDb, 'Fach').id]).toEqual([mathe.id]);
    expect(exams[0]!.values[propOf(examDb, 'Themen').id]).toBe('Kapitel 3');
    const art = propOf(examDb, 'Art');
    expect(art.config.options!.find((o) => o.id === exams[0]!.values[art.id])?.name).toBe(
      'Klassenarbeit',
    );

    // Eigene Note zur Klausur: Notenschnitt im Fach
    const grade = await owner.post(`/api/databases/${setup.databases.grades}/rows`, {
      title: 'Erste Klassenarbeit',
      values: {
        [propOf(gradeDb, 'Note').id]: 2,
        [propOf(gradeDb, 'Fach').id]: [mathe.id],
        [propOf(gradeDb, 'Klausur').id]: [exams[0]!.id],
      },
    });
    expect(grade.status, JSON.stringify(grade.body)).toBe(201);
    const withGrade = (await rows(setup.databases.subjects!)).find((x) => x.id === mathe.id)!;
    expect(withGrade.values[propOf(subjectDb, 'Notenschnitt').id]).toBe(2);

    // Erneuter Abgleich ändert nichts und behält die eigenen Zeilen
    const again = await owner.post(`${base()}/${conn.id}/sync`);
    expect(again.body.run).toMatchObject({ status: 'succeeded', stats: { created: 0, errors: 0 } });
    expect(await rows(setup.databases.grades!)).toHaveLength(1);
  });

  it('nur für die eigene WebUntis-Verbindung und mit gültigen Angaben', async () => {
    const conn = await connect();
    const member = await addMember(app, owner, ws, 'member@test.local');
    const foreign = await member.client.post(`${base()}/${conn.id}/school`, {});
    expect(foreign.status).toBe(404);
    const invalid = await owner.post(`${base()}/${conn.id}/school`, { scope: 'PUBLIC' });
    expect(invalid.status).toBe(422);
    const unknown = await owner.post(`${base()}/${conn.id}/school`, { extra: true });
    expect(unknown.status).toBe(422);

    // Elternseite ohne Schreibrecht: nicht sichtbar
    const secret = await member.client.post(`/api/workspaces/${ws}/pages`, { title: 'Privat' });
    expect(secret.status).toBe(201);
    const hidden = await owner.post(`${base()}/${conn.id}/school`, { parentId: secret.body.id });
    expect(hidden.status).toBe(404);
  });
});

describe('WebUntis: Hausaufgaben, Klausuren und Noten im Bereich Schule', () => {
  it('Hausaufgabe ist zur nächsten Stunde des Fachs fällig, ohne Entfall und Ferien', async () => {
    const mathe = (id: number, offset: number, extra: object = {}) => ({
      id,
      date: day(offset),
      startTime: 800,
      endTime: 845,
      su: [{ id: 1, name: 'M' }],
      te: [{ id: 10, name: 'MUE', longname: 'Müller' }],
      ro: [{ id: 5, name: 'R101' }],
      ...extra,
    });
    untis.periods = [
      mathe(1, 1),
      // Doppelstunde am selben Tag zählt nicht
      { ...mathe(2, 1), startTime: 845, endTime: 930 },
      mathe(3, 3, { code: 'cancelled' }),
      mathe(4, 8),
      mathe(5, 10),
    ];
    untis.holidays = [
      { id: 1, name: 'BT', longName: 'Brückentag', startDate: day(7), endDate: day(9) },
    ];
    const created = await owner.post(base(), {
      type: 'webuntis',
      name: 'Schule',
      config: { loginUrl: LOGIN_URL, username: 'alex' },
      secrets: { password: 'geheim' },
    });
    const setup = (await owner.post(`${base()}/${created.body.id}/school`, { gradeScale: '1-6' }))
      .body as { areaId: string; databases: Record<string, string> };
    const lessonDb = await database(setup.databases.lessons!);
    const zeit = lessonDb.properties.find((p) => p.name === 'Zeit')!.id;
    const lessons = (await rows(setup.databases.lessons!)).sort((a, b) =>
      String((a.values[zeit] as { start: string }).start).localeCompare(
        String((b.values[zeit] as { start: string }).start),
      ),
    );
    expect(lessons).toHaveLength(5);
    const [first, , , , last] = lessons;

    const ctx = await owner.get(`/api/pages/${first!.id}/school`);
    expect(ctx.status).toBe(200);
    expect(ctx.body.area).toMatchObject({
      areaId: setup.areaId,
      role: 'lessons',
      gradeScale: '1-6',
    });
    // Seiten außerhalb des Bereichs haben keinen Kontext
    const none = await owner.get(`/api/pages/${setup.databases.lessons}/school`);
    expect(none.status).toBe(200);
    expect(none.body).toEqual({ area: null });

    const hw = await owner.post(`/api/school-areas/${setup.areaId}/homework`, {
      lessonId: first!.id,
      title: 'Aufgaben S. 12',
    });
    expect(hw.status, JSON.stringify(hw.body)).toBe(201);
    const homeworkDb = await database(setup.databases.homework!);
    const hp = (name: string) => homeworkDb.properties.find((p) => p.name === name)!.id;
    const subjects = await rows(setup.databases.subjects!);
    expect(hw.body.values[hp('Fach')]).toEqual([subjects[0]!.id]);
    expect(hw.body.values[hp('Aufgegeben in')]).toEqual([first!.id]);
    expect(hw.body.values[hp('Fällig in')]).toEqual([last!.id]);
    const lastDay = new Date((last!.values[zeit] as { start: string }).start)
      .toISOString()
      .slice(0, 10);
    expect(hw.body.values[hp('Fällig')]).toMatchObject({ start: lastDay, hasTime: false });

    const exam = await owner.post(`/api/school-areas/${setup.areaId}/exams`, {
      lessonId: last!.id,
      title: 'Klassenarbeit',
    });
    expect(exam.status, JSON.stringify(exam.body)).toBe(201);
    const examDb = await database(setup.databases.exams!);
    const ep = (name: string) => examDb.properties.find((p) => p.name === name)!.id;
    expect(exam.body.values[ep('Fach')]).toEqual([subjects[0]!.id]);
    expect(exam.body.values[ep('Datum')]).toMatchObject({
      start: (last!.values[zeit] as { start: string }).start,
    });

    // Validierung
    expect(
      (await owner.post(`/api/school-areas/${setup.areaId}/homework`, { lessonId: first!.id }))
        .status,
    ).toBe(422);
    // Eine Zeile aus einer anderen Datenbank ist keine Stunde
    expect(
      (
        await owner.post(`/api/school-areas/${setup.areaId}/homework`, {
          lessonId: subjects[0]!.id,
          title: 'x',
        })
      ).status,
    ).toBe(404);
  });

  it('Notenschnitt gewichtet je Fach und Halbjahr, Bereich für Fremde unsichtbar', async () => {
    const created = await owner.post(base(), {
      type: 'webuntis',
      name: 'Schule',
      config: { loginUrl: LOGIN_URL, username: 'alex' },
      secrets: { password: 'geheim' },
    });
    const setup = (await owner.post(`${base()}/${created.body.id}/school`, {})).body as {
      areaId: string;
      databases: Record<string, string>;
    };
    const subjects = await rows(setup.databases.subjects!);
    const mathe = subjects.find((s) => s.title === 'Mathematik')!;
    const gradeDb = await database(setup.databases.grades!);
    const gp = (name: string) => gradeDb.properties.find((p) => p.name === name)!.id;
    const add = async (grade: number, date: string, weight?: number) => {
      const r = await owner.post(`/api/databases/${setup.databases.grades}/rows`, {
        title: `Note ${grade}`,
        values: {
          [gp('Note')]: grade,
          [gp('Fach')]: [mathe.id],
          [gp('Datum')]: { start: date },
          ...(weight !== undefined ? { [gp('Gewichtung')]: weight } : {}),
        },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body as { values: Record<string, unknown> };
    };
    const g1 = await add(2, '2026-10-05', 2);
    await add(3, '2026-11-20');
    await add(1, '2027-03-01');
    expect(g1.values[gp('Halbjahr')]).toBe('1. Halbjahr');

    const r = await owner.get(`/api/school-areas/${setup.areaId}/grades`);
    expect(r.status).toBe(200);
    const m = (r.body.subjects as { title: string }[]).find((s) => s.title === 'Mathematik');
    // (2*2 + 3 + 1) / 4 = 2
    expect(m).toMatchObject({
      average: 2,
      weightSum: 4,
      count: 3,
      terms: [
        { schoolYear: '2026/27', term: 1, average: 2.33, count: 2 },
        { schoolYear: '2026/27', term: 2, average: 1, count: 1 },
      ],
    });
    expect(r.body.average).toBe(2);
    // Gewichteter Schnitt auch als Spalte im Fach
    const subjectDb = await database(setup.databases.subjects!);
    const withGrades = (await rows(setup.databases.subjects!)).find((s) => s.id === mathe.id)!;
    expect(withGrades.values[subjectDb.properties.find((p) => p.name === 'Notenschnitt')!.id]).toBe(
      2,
    );

    // Mitglied ohne Zugriff auf den privaten Bereich
    const member = await addMember(app, owner, ws, 'member2@test.local');
    expect((await member.client.get(`/api/school-areas/${setup.areaId}/grades`)).status).toBe(404);
    const lesson = (await rows(setup.databases.lessons!))[0]!;
    expect((await member.client.get(`/api/pages/${lesson.id}/school`)).status).toBe(404);
    expect(
      (
        await member.client.post(`/api/school-areas/${setup.areaId}/homework`, {
          lessonId: lesson.id,
          title: 'x',
        })
      ).status,
    ).toBe(404);
  });
});

describe('WebUntis: Fächer als Auswahl in anderen Tabellen', () => {
  it('neue Fächer aus dem Abgleich erscheinen als Option', async () => {
    const created = await owner.post(base(), {
      type: 'webuntis',
      name: 'Schule',
      config: { loginUrl: LOGIN_URL, username: 'alex' },
      secrets: { password: 'geheim' },
    });
    const setup = (await owner.post(`${base()}/${created.body.id}/school`, {})).body as {
      databases: Record<string, string>;
    };
    const plan = await owner.post(`/api/workspaces/${ws}/databases`, { title: 'Lernplan' });
    const fach = await owner.post(`/api/databases/${plan.body.id}/properties`, {
      name: 'Fach',
      type: 'select',
      config: { optionsFrom: setup.databases.subjects },
    });
    expect(fach.status, JSON.stringify(fach.body)).toBe(201);
    expect(fach.body.config.options.map((o: { name: string }) => o.name).sort()).toEqual([
      'Deutsch',
      'Mathematik',
    ]);

    untis.subjects.push({ id: 3, name: 'E', longName: 'Englisch' });
    untis.periods.push({
      id: 3,
      date: day(2),
      startTime: 800,
      endTime: 845,
      su: [{ id: 3, name: 'E' }],
      te: [{ id: 12, name: 'WEB', longname: 'Weber' }],
      ro: [{ id: 6, name: 'R102' }],
    });
    untis.importTime++;
    const run = await owner.post(`${base()}/${created.body.id}/sync`);
    expect(run.body.run).toMatchObject({ status: 'succeeded' });
    const props = (await database(plan.body.id)).properties;
    expect(props.find((p) => p.id === fach.body.id)!.config.options!.map((o) => o.name)).toContain(
      'Englisch',
    );
  });
});

describe('WebUntis: Hinweise zum Stundenplan', () => {
  it('Hinweise an- und ausschalten, nur mit Zugriff auf den Bereich', async () => {
    const created = await owner.post(base(), {
      type: 'webuntis',
      name: 'Schule',
      config: { loginUrl: LOGIN_URL, username: 'alex' },
      secrets: { password: 'geheim' },
    });
    const cid = created.body.id as string;
    expect((await owner.get(`${base()}/${cid}/school`)).body).toEqual({ area: null });
    const setup = (await owner.post(`${base()}/${cid}/school`, {})).body as {
      areaId: string;
      pageId: string;
    };
    const r = await owner.get(`${base()}/${cid}/school`);
    expect(r.status).toBe(200);
    expect(r.body.area).toEqual({
      id: setup.areaId,
      pageId: setup.pageId,
      notify: true,
      eveningHour: null,
      canEdit: true,
    });

    const off = await owner.patch(`/api/school-areas/${setup.areaId}`, { notify: false });
    expect(off.status).toBe(200);
    expect(off.body.notify).toBe(false);

    // Vorschau auf morgen: einzeln an und aus, der Schalter für Hinweise bleibt
    const area = `/api/school-areas/${setup.areaId}`;
    expect((await owner.patch(area, { eveningHour: 19 })).body).toMatchObject({
      eveningHour: 19,
      notify: false,
    });
    expect((await owner.patch(area, { eveningHour: 3 })).status).toBe(422);
    expect((await owner.patch(area, {})).body.eveningHour).toBe(19);
    expect((await owner.patch(area, { eveningHour: null })).body.eveningHour).toBeNull();
    expect((await owner.get(`${base()}/${cid}/school`)).body.area.notify).toBe(false);
    expect((await owner.patch(`/api/school-areas/${setup.areaId}`, { notify: 'ja' })).status).toBe(
      422,
    );
    expect(
      (await owner.patch(`/api/school-areas/${setup.areaId}`, { notify: true, extra: 1 })).status,
    ).toBe(422);

    // Mitglied ohne Zugriff auf den privaten Bereich: sieht ihn nicht und kann nichts ändern
    const member = await addMember(app, owner, ws, 'member3@test.local');
    expect((await member.client.get(`${base()}/${cid}/school`)).body).toEqual({ area: null });
    expect(
      (await member.client.patch(`/api/school-areas/${setup.areaId}`, { notify: true })).status,
    ).toBe(404);
  });
});

describe('WebUntis: Stundenplan und Schul-Karten', () => {
  const iso = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  async function setup(scope: 'PRIVATE' | 'TEAM' = 'PRIVATE') {
    const conn = (
      await owner.post(base(), {
        type: 'webuntis',
        name: 'Schule',
        config: { loginUrl: LOGIN_URL, username: 'alex' },
        secrets: { password: 'geheim' },
      })
    ).body as { id: string };
    const res = await owner.post(`${base()}/${conn.id}/school`, { scope });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return {
      conn,
      area: res.body as { areaId: string; pageId: string; databases: Record<string, string> },
    };
  }
  const plan = async (c: Client, areaId: string, from = iso(0), to = iso(14)) =>
    c.get(`/api/school-areas/${areaId}/timetable?from=${from}&to=${to}&tz=UTC`);

  beforeEach(() => {
    untis.subjects = [
      { id: 1, name: 'Ma 11.1', longName: 'Mathematik 11.1' },
      { id: 2, name: 'Deu 11.2', longName: 'Deutsch 11.2' },
      { id: 3, name: 'Mittag', longName: 'Mittagessen' },
    ];
    const p = (id: number, d: number, su: number, start: number, extra = {}) => ({
      id,
      date: day(d),
      startTime: start,
      endTime: start + 40,
      su: [{ id: su, name: String(untis.subjects[su - 1]!.name) }],
      ro: [{ id: 5, name: 'R101' }],
      ...extra,
    });
    untis.periods = [
      p(1, 1, 1, 800, { code: 'cancelled' }),
      p(2, 2, 1, 800, { substText: 'Klausur' }),
      p(3, 2, 2, 900, { substText: 'selbstständiges Arbeiten' }),
      p(4, 2, 3, 1200),
      p(5, 9, 1, 800),
    ];
    untis.holidays = [
      { id: 1, name: 'Frei', longName: 'Brückentag', startDate: day(4), endDate: day(5) },
    ];
  });

  it('liefert Stunden mit lesbaren Namen, Zustand, Farben und nächstem Schultag', async () => {
    const { conn, area } = await setup();
    const list = await owner.get(`/api/workspaces/${ws}/school-areas`);
    expect(list.body).toMatchObject([{ id: area.areaId, pageId: area.pageId }]);

    const res = await plan(owner, area.areaId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(
      res.body.lessons.map((l: Record<string, unknown>) => [l.title, l.day, l.state, l.room]),
    ).toEqual([
      ['Mathematik', iso(1), 'cancelled', 'R101'],
      ['Mathematik', iso(2), 'exam', 'R101'],
      ['Deutsch', iso(2), 'note', 'R101'],
      ['Mittagessen', iso(2), 'normal', 'R101'],
      ['Mathematik', iso(9), 'normal', 'R101'],
    ]);
    expect(res.body).toMatchObject({
      canEdit: true,
      nextSchoolDay: iso(2),
      lastDay: iso(9),
      holidays: [{ title: 'Brückentag', start: iso(4), end: iso(5) }],
      sync: { connectionId: conn.id, canSync: true, error: null },
    });
    expect(res.body.sync.lastSyncedAt).toBeTruthy();
    const colors = new Map(
      res.body.subjects.map((s: { title: string; color: string }) => [s.title, s.color]),
    );
    expect(colors.get('Mittagessen')).toBe('gray');
    expect(colors.get('Mathematik')).not.toBe(colors.get('Deutsch'));
    // Zeitraum ohne Stunden: der nächste Schultag bleibt bekannt
    const later = await plan(owner, area.areaId, iso(20), iso(26));
    expect(later.body).toMatchObject({ lessons: [], nextSchoolDay: iso(2) });
  });

  it('prüft den Zeitraum', async () => {
    const { area } = await setup();
    const bad = async (q: string) =>
      (await owner.get(`/api/school-areas/${area.areaId}/timetable${q}`)).status;
    expect(await bad('')).toBe(422);
    expect(await bad(`?from=${iso(2)}&to=${iso(1)}`)).toBe(422);
    expect(await bad(`?from=${iso(0)}&to=${iso(60)}`)).toBe(422);
  });

  it('zeigt Hausaufgaben und Klausuren an der Stunde und in den Karten', async () => {
    const { area } = await setup();
    const first = (await plan(owner, area.areaId)).body.lessons as { id: string; day: string }[];
    const hw = await owner.post(`/api/school-areas/${area.areaId}/homework`, {
      lessonId: first[1]!.id,
      title: 'S. 42 Nr. 3',
    });
    expect(hw.status).toBe(201);
    const exam = await owner.post(`/api/school-areas/${area.areaId}/exams`, {
      lessonId: first[4]!.id,
      title: 'Klausur Mathematik',
    });
    expect(exam.status).toBe(201);

    const lessons = (await plan(owner, area.areaId)).body.lessons;
    expect(lessons[4]).toMatchObject({
      state: 'exam',
      homework: [{ title: 'S. 42 Nr. 3', done: false }],
      exams: [{ title: 'Klausur Mathematik' }],
    });

    const agenda = (await owner.get(`/api/school-areas/${area.areaId}/agenda?tz=UTC`)).body;
    expect(agenda.homework).toMatchObject([{ title: 'S. 42 Nr. 3', due: iso(9), done: false }]);
    // Die angekündigte Klausur aus dem Vertretungstext zählt mit
    expect(agenda.exams.map((e: { day: string; source: string }) => [e.day, e.source])).toEqual([
      [iso(2), 'lesson'],
      [iso(9), 'exam'],
    ]);

    await owner.patch(`/api/databases/${agenda.databases.homework}/rows/${hw.body.id}/properties`, {
      values: { [agenda.doneProperty]: true },
    });
    const after = (await owner.get(`/api/school-areas/${area.areaId}/agenda?tz=UTC`)).body;
    expect(after.homework).toEqual([]);
  });

  it('Klausur in einer Doppelstunde gilt für beide Stunden', async () => {
    untis.periods.push({ ...untis.periods[4]!, id: 6, startTime: 845, endTime: 925 });
    const { area } = await setup();
    const at = async () =>
      ((await plan(owner, area.areaId)).body.lessons as Record<string, string>[]).filter(
        (l) => l.day === iso(9),
      );
    const [a, b] = await at();
    const res = await owner.post(`/api/school-areas/${area.areaId}/exams`, {
      lessonId: a!.id,
      untilLessonId: b!.id,
      title: 'Klausur',
    });
    expect(res.status).toBe(201);
    expect((await at()).map((l) => l.state)).toEqual(['exam', 'exam']);
  });

  it('blendet Stunden aus, die nicht mehr im Plan stehen, und macht dort nichts fällig', async () => {
    const { conn, area } = await setup();
    const before = (await plan(owner, area.areaId)).body.lessons as { id: string }[];
    untis.periods = untis.periods.filter((x) => x.id !== 5);
    untis.importTime += 1000;
    expect((await owner.post(`${base()}/${conn.id}/sync`)).status).toBeLessThan(300);
    const lessons = (await plan(owner, area.areaId)).body.lessons as { day: string }[];
    expect(lessons.map((l) => l.day)).toEqual([iso(1), iso(2), iso(2), iso(2)]);
    await owner.post(`/api/school-areas/${area.areaId}/homework`, {
      lessonId: before[1]!.id,
      title: 'Ohne nächste Stunde',
    });
    const agenda = (await owner.get(`/api/school-areas/${area.areaId}/agenda?tz=UTC`)).body;
    expect(agenda.homework).toMatchObject([{ title: 'Ohne nächste Stunde', due: null }]);
  });

  it('Farbe eines Fachs ändern und zurücksetzen', async () => {
    const { area } = await setup();
    const subject = async () =>
      (await plan(owner, area.areaId)).body.subjects.find(
        (s: { title: string }) => s.title === 'Deutsch',
      ) as { id: string; color: string };
    const { id, color } = await subject();
    const patch = (body: unknown) => owner.patch(`/api/school-areas/${area.areaId}`, body);
    expect((await patch({ subjectColor: { subjectId: id, color: 'pink' } })).status).toBe(200);
    expect((await subject()).color).toBe('pink');
    // Der Schalter für Hinweise bleibt davon unberührt
    expect((await patch({ subjectColor: { subjectId: id, color: null } })).body.notify).toBe(true);
    expect((await subject()).color).toBe(color);
    expect((await patch({ subjectColor: { subjectId: id, color: 'neon' } })).status).toBe(422);
    expect((await patch({ subjectColor: { subjectId: area.pageId, color: 'pink' } })).status).toBe(
      404,
    );
  });

  it('ist für andere unsichtbar; im Team sichtbar, aber ohne Abgleich', async () => {
    const { area } = await setup();
    const other = (await addMember(app, owner, ws, 'sam@example.com')).client;
    expect((await other.get(`/api/workspaces/${ws}/school-areas`)).body).toEqual([]);
    expect((await plan(other, area.areaId)).status).toBe(404);
    expect((await other.get(`/api/school-areas/${area.areaId}/agenda`)).status).toBe(404);

    const team = await setup('TEAM');
    const seen = await plan(other, team.area.areaId);
    expect(seen.status).toBe(200);
    expect(seen.body.sync).toMatchObject({ canSync: false, error: null });
  });

  it('Schul-Karten lassen sich auf dem Dashboard speichern', async () => {
    const { area } = await setup();
    const res = await owner.put(`/api/workspaces/${ws}/dashboard`, {
      widgets: [
        { id: 't', type: 'timetable', x: 0, y: 0, w: 12, h: 13, schoolAreaId: area.areaId },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.widgets[0]).toMatchObject({ type: 'timetable', schoolAreaId: area.areaId });
  });
});
