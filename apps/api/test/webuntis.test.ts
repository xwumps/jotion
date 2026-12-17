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
