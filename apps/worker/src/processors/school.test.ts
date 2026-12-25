import { createPrismaClient } from '@jotion/db';
import { LESSON_STATUS } from '@jotion/integrations';
import { afterAll, describe, expect, it } from 'vitest';
import { describe as describeLesson, runSchoolNotices } from './school';
import { eveningMessage, runSchoolEvening } from './school-evening';

// Läuft gegen DATABASE_URL (Testdatenbank). Legt eigene Daten an und räumt sie auf.
const db = createPrismaClient();
afterAll(() => db.$disconnect());

const OPTIONS = Object.values(LESSON_STATUS).map((name, i) => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  name,
  color: 'gray',
}));
const optionId = (name: string) => OPTIONS.find((o) => o.name === name)!.id;

async function setup() {
  const s = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const user = await db.user.create({
    data: { email: `s-${s}@test.local`, name: 'Alex', passwordHash: 'x' },
  });
  const ws = await db.workspace.create({
    data: { name: 'Schule', members: { create: { userId: user.id, role: 'OWNER' } } },
  });
  const base = {
    workspaceId: ws.id,
    position: 'a0',
    scope: 'TEAM' as const,
    ownerId: user.id,
    createdById: user.id,
    lastEditedById: user.id,
  };
  const root = await db.page.create({ data: { ...base, title: 'Schule' } });
  const lessons = await db.page.create({
    data: { ...base, title: 'Stunden', kind: 'DATABASE', parentId: root.id },
  });
  await db.database.create({ data: { id: lessons.id, workspaceId: ws.id } });
  const prop = (
    name: string,
    type: 'date' | 'select' | 'text',
    position: string,
    config?: object,
  ) =>
    db.dbProperty.create({
      data: { databaseId: lessons.id, type, name, position, ...(config ? { config } : {}) },
    });
  const date = await prop('Zeit', 'date', 'a0');
  const status = await prop('Status', 'select', 'a1', { options: OPTIONS });
  const teacher = await prop('Lehrkraft', 'text', 'a2');
  const originalTeacher = await prop('Statt Lehrkraft', 'text', 'a3');
  const area = await db.schoolArea.create({
    data: {
      workspaceId: ws.id,
      pageId: root.id,
      databases: { lessons: lessons.id },
      properties: {
        lessons: {
          date: date.id,
          status: status.id,
          teacher: teacher.id,
          originalTeacher: originalTeacher.id,
        },
      },
    },
  });
  const lesson = async (title: string, start: Date, st: string, t?: [string, string]) => {
    const row = await db.page.create({
      data: { ...base, title, kind: 'DATABASE_ROW', parentId: lessons.id, databaseId: lessons.id },
    });
    const v = { rowId: row.id, databaseId: lessons.id };
    await db.propertyValue.create({
      data: { ...v, propertyId: date.id, vDateStart: start, vDateHasTime: true },
    });
    await db.propertyValue.create({
      data: { ...v, propertyId: status.id, vOptionIds: [optionId(st)] },
    });
    if (t) {
      await db.propertyValue.create({ data: { ...v, propertyId: teacher.id, vText: t[0] } });
      await db.propertyValue.create({
        data: { ...v, propertyId: originalTeacher.id, vText: t[1] },
      });
    }
    return row;
  };
  const setStatus = (rowId: string, st: string) =>
    db.propertyValue.updateMany({
      where: { rowId, propertyId: status.id },
      data: { vOptionIds: [optionId(st)] },
    });
  const cleanup = async () => {
    await db.workspace.delete({ where: { id: ws.id } });
    await db.user.delete({ where: { id: user.id } });
  };
  return { user, ws, area, lesson, setStatus, cleanup };
}

const inbox = (userId: string) =>
  db.notification.findMany({ where: { userId, type: 'school' }, orderBy: { createdAt: 'asc' } });

describe('Hinweise zum Stundenplan', () => {
  it('erfasst beim ersten Lauf still und meldet danach neue Änderungen einmal', async () => {
    const s = await setup();
    const now = new Date('2027-03-01T06:00:00.000Z');
    const at = (h: number, day = 1) => new Date(Date.UTC(2027, 2, day, h, 0));
    // Steht schon im Plan, bevor die Hinweise laufen: kein Hinweis
    await s.lesson('Mathematik', at(8), LESSON_STATUS.cancelled);
    const english = await s.lesson('Englisch', at(9), LESSON_STATUS.normal, ['Frau B', 'Herr A']);
    // Vergangene Stunde und Stunde in mehr als sieben Tagen: nie
    await s.lesson('Kunst', new Date('2027-02-27T08:00:00.000Z'), LESSON_STATUS.cancelled);
    await s.lesson('Musik', at(8, 12), LESSON_STATUS.cancelled);

    await runSchoolNotices(db, now);
    expect(await inbox(s.user.id)).toHaveLength(0);
    expect((await db.schoolArea.findUnique({ where: { id: s.area.id } }))?.noticesSince).toEqual(
      now,
    );

    // Neue Vertretung: ein Hinweis samt Echtzeit-Ereignis und Push
    await s.setStatus(english.id, LESSON_STATUS.substitution);
    const pushed: { userId: string; title: string; body: string; url: string }[] = [];
    const push = async (userId: string, m: { title: string; body: string; url: string }) => {
      pushed.push({ userId, ...m });
      return 1;
    };
    await runSchoolNotices(db, now, push, 'Europe/Berlin');
    await runSchoolNotices(db, now, push, 'Europe/Berlin');
    const items = await inbox(s.user.id);
    expect(items).toHaveLength(1);
    expect(items[0]!.pageId).toBe(english.id);
    expect(items[0]!.payload).toMatchObject({
      excerpt: 'Vertretung · Frau B statt Herr A',
      status: LESSON_STATUS.substitution,
      hasTime: true,
    });
    expect(pushed).toEqual([
      expect.objectContaining({
        userId: s.user.id,
        title: 'Vertretung: Englisch',
        url: `/w/${s.ws.id}/p/${english.id}`,
      }),
    ]);
    expect(pushed[0]!.body).toContain('10:00');
    expect(pushed[0]!.body).toContain('Frau B statt Herr A');
    const ev = await db.changeEvent.findFirst({ where: { entityId: items[0]!.id } });
    expect(ev?.audienceUserId).toBe(s.user.id);
    expect(ev?.payload).toMatchObject({ kind: 'school', pageId: english.id });

    // Aus der Vertretung wird Entfall: neuer Hinweis
    await s.setStatus(english.id, LESSON_STATUS.cancelled);
    await runSchoolNotices(db, now);
    expect(await inbox(s.user.id)).toHaveLength(2);
    await s.cleanup();
  });

  it('meldet nichts, wenn Hinweise aus sind oder die Stunde nicht sichtbar ist', async () => {
    const s = await setup();
    const now = new Date('2027-03-01T06:00:00.000Z');
    await runSchoolNotices(db, now);
    await db.schoolArea.update({ where: { id: s.area.id }, data: { notify: false } });
    await s.lesson('Physik', new Date('2027-03-02T08:00:00.000Z'), LESSON_STATUS.roomChange);
    await runSchoolNotices(db, now);
    expect(await inbox(s.user.id)).toHaveLength(0);

    // Wieder an, aber die Person ist kein Mitglied mehr
    await db.schoolArea.update({ where: { id: s.area.id }, data: { notify: true } });
    await db.workspaceMember.deleteMany({ where: { workspaceId: s.ws.id } });
    await s.lesson('Chemie', new Date('2027-03-02T09:00:00.000Z'), LESSON_STATUS.cancelled);
    await runSchoolNotices(db, now);
    expect(await inbox(s.user.id)).toHaveLength(0);
    await s.cleanup();
  });

  it('beschreibt Änderungen knapp', () => {
    expect(describeLesson(LESSON_STATUS.cancelled, { info: 'Ausflug' }, true)).toBe(
      'Entfall · Ausflug',
    );
    expect(
      describeLesson(LESSON_STATUS.roomChange, { room: 'B12', originalRoom: 'A01' }, false),
    ).toBe('Raumänderung · B12 instead of A01');
    expect(describeLesson(LESSON_STATUS.substitution, { teacher: 'Frau B' }, true)).toBe(
      'Vertretung · Frau B',
    );
  });
});

describe('Vorschau auf morgen', () => {
  const NOW = new Date('2027-03-01T18:05:00.000Z'); // 19:05 in Berlin
  const TZ = 'Europe/Berlin';

  it('sendet einmal am Abend, nur vor einem Schultag und nur an Mitglieder', async () => {
    const s = await setup();
    const got: { userId: string; title: string; body: string; url: string }[] = [];
    const push = async (userId: string, m: { title: string; body: string; url: string }) => {
      if (userId === s.user.id) got.push({ userId, ...m });
      return 1;
    };
    const at = (h: number, day = 2) => new Date(Date.UTC(2027, 2, day, h));
    await s.lesson('Mathe', at(7), LESSON_STATUS.cancelled);
    await s.lesson('Deutsch', at(8), LESSON_STATUS.normal);
    await s.lesson('Kunst', at(8, 4), LESSON_STATUS.normal);
    const run = (now = NOW) => runSchoolEvening(db, now, push, TZ);
    const set = (data: object) => db.schoolArea.update({ where: { id: s.area.id }, data });

    await run(); // aus
    await set({ eveningHour: 20 });
    await run(); // noch zu früh
    expect(got).toHaveLength(0);
    await set({ eveningHour: 19 });
    await Promise.all([run(), run()]);
    await run();
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({
      title: 'Morgen: 09:00 bis 09:00',
      body: 'Deutsch\nEntfall: Mathe',
      url: `/w/${s.ws.id}/p/${s.area.pageId}`,
    });

    // Am nächsten Abend: übermorgen ist frei, danach wieder Schule
    await run(new Date('2027-03-02T18:05:00.000Z'));
    expect(got).toHaveLength(1);
    await db.workspaceMember.deleteMany({ where: { workspaceId: s.ws.id } });
    await run(new Date('2027-03-03T18:05:00.000Z'));
    expect(got).toHaveLength(1);
    await s.cleanup();
  });

  it('nennt Klausuren und offene Hausaufgaben des nächsten Tages', async () => {
    const s = await setup();
    const base = { workspaceId: s.ws.id, position: 'a0', scope: 'TEAM' as const };
    const by = { ownerId: s.user.id, createdById: s.user.id, lastEditedById: s.user.id };
    const hw = await db.page.create({ data: { ...base, ...by, title: 'HA', kind: 'DATABASE' } });
    await db.database.create({ data: { id: hw.id, workspaceId: s.ws.id } });
    const prop = (type: 'date' | 'checkbox', name: string) =>
      db.dbProperty.create({ data: { databaseId: hw.id, type, name, position: name } });
    const due = await prop('date', 'a');
    const done = await prop('checkbox', 'b');
    for (const [title, day, checked] of [
      ['Vokabeln', 2, false],
      ['Fertig', 2, true],
      ['Später', 3, false],
    ] as const) {
      const row = await db.page.create({
        data: { ...base, ...by, title, kind: 'DATABASE_ROW', databaseId: hw.id, parentId: hw.id },
      });
      const v = { rowId: row.id, databaseId: hw.id };
      await db.propertyValue.create({
        data: { ...v, propertyId: due.id, vDateStart: new Date(Date.UTC(2027, 2, day)) },
      });
      await db.propertyValue.create({ data: { ...v, propertyId: done.id, vBool: checked } });
    }
    await s.lesson('Deutsch', new Date('2027-03-02T08:00:00.000Z'), LESSON_STATUS.normal);
    const area = await db.schoolArea.findUniqueOrThrow({ where: { id: s.area.id } });
    await db.schoolArea.update({
      where: { id: area.id },
      data: {
        eveningHour: 19,
        databases: { ...(area.databases as object), homework: hw.id },
        properties: { ...(area.properties as object), homework: { due: due.id, done: done.id } },
      },
    });
    let body = '';
    await runSchoolEvening(
      db,
      NOW,
      async (userId, m) => {
        if (userId === s.user.id) body = m.body;
        return 1;
      },
      TZ,
    );
    expect(body).toBe('Deutsch\nNoch offen: Vokabeln');
    await s.cleanup();
  });

  it('meldet, wenn alles ausfällt', () => {
    const start = new Date('2027-03-02T07:00:00.000Z');
    const lessons = [{ title: 'Mathe', start, end: null, status: LESSON_STATUS.cancelled }];
    expect(eveningMessage({ lessons, exams: ['Bio'], homework: [] }, true, TZ)).toEqual({
      title: 'Morgen fällt alles aus',
      body: 'Entfall: Mathe\nKlausur: Bio',
    });
  });
});
