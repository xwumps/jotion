import { createPrismaClient } from '@jotion/db';
import { LESSON_STATUS } from '@jotion/integrations';
import { afterAll, describe, expect, it } from 'vitest';
import { describe as describeLesson, runSchoolNotices } from './school';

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
