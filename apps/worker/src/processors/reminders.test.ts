import { createPrismaClient } from '@jotion/db';
import { afterAll, describe, expect, it } from 'vitest';
import { runReminders } from './reminders';

// Läuft gegen DATABASE_URL (Testdatenbank). Legt eigene Daten an und räumt sie auf.
const db = createPrismaClient();
afterAll(() => db.$disconnect());

async function setup(start: Date, hasTime: boolean) {
  const s = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const user = await db.user.create({
    data: { email: `r-${s}@test.local`, name: 'R', passwordHash: 'x' },
  });
  const ws = await db.workspace.create({
    data: { name: 'Erinnerungen', members: { create: { userId: user.id, role: 'OWNER' } } },
  });
  const base = {
    workspaceId: ws.id,
    position: 'a0',
    scope: 'TEAM' as const,
    ownerId: user.id,
    createdById: user.id,
    lastEditedById: user.id,
  };
  const dbPage = await db.page.create({ data: { ...base, title: 'Termine', kind: 'DATABASE' } });
  await db.database.create({ data: { id: dbPage.id, workspaceId: ws.id } });
  const prop = await db.dbProperty.create({
    data: { databaseId: dbPage.id, type: 'date', name: 'Fällig', position: 'a0' },
  });
  const row = await db.page.create({
    data: {
      ...base,
      title: 'Zahnarzt',
      kind: 'DATABASE_ROW',
      parentId: dbPage.id,
      databaseId: dbPage.id,
    },
  });
  await db.propertyValue.create({
    data: {
      rowId: row.id,
      propertyId: prop.id,
      databaseId: dbPage.id,
      vDateStart: start,
      vDateHasTime: hasTime,
    },
  });
  const cleanup = async () => {
    await db.workspace.delete({ where: { id: ws.id } });
    await db.user.delete({ where: { id: user.id } });
  };
  return { user, ws, row, prop, cleanup };
}

const inbox = (userId: string) => db.notification.findMany({ where: { userId, type: 'reminder' } });

describe('Erinnerungen', () => {
  it('erinnert einmal zur fälligen Zeit, bei neuem Datum erneut', async () => {
    const start = new Date('2027-05-10T10:00:00.000Z');
    const s = await setup(start, true);
    await db.dateReminder.create({
      data: {
        workspaceId: s.ws.id,
        rowId: s.row.id,
        propertyId: s.prop.id,
        userId: s.user.id,
        offset: '15m',
        timeZone: 'Europe/Berlin',
      },
    });
    // Noch zu früh
    await runReminders(db, new Date('2027-05-10T09:40:00.000Z'));
    expect(await inbox(s.user.id)).toHaveLength(0);
    // Fällig: genau eine Benachrichtigung samt Echtzeit-Ereignis und Push
    const pushed: { userId: string; title: string; url: string }[] = [];
    const push = async (userId: string, m: { title: string; url: string }) => {
      pushed.push({ userId, ...m });
      return 1;
    };
    await runReminders(db, new Date('2027-05-10T09:46:00.000Z'), push);
    await runReminders(db, new Date('2027-05-10T09:50:00.000Z'), push);
    expect(pushed).toEqual([
      expect.objectContaining({
        userId: s.user.id,
        title: 'Erinnerung: Zahnarzt',
        url: `/w/${s.ws.id}/p/${s.row.id}`,
      }),
    ]);
    const items = await inbox(s.user.id);
    expect(items).toHaveLength(1);
    expect(items[0]!.payload).toMatchObject({ excerpt: 'Fällig', hasTime: true });
    const ev = await db.changeEvent.findFirst({ where: { entityId: items[0]!.id } });
    expect(ev?.audienceUserId).toBe(s.user.id);
    // Datum verschoben: neue Erinnerung
    const moved = new Date('2027-05-11T10:00:00.000Z');
    await db.propertyValue.updateMany({ where: { rowId: s.row.id }, data: { vDateStart: moved } });
    await runReminders(db, new Date('2027-05-11T09:50:00.000Z'));
    expect(await inbox(s.user.id)).toHaveLength(2);
    await s.cleanup();
  });

  it('überspringt lange überfällige Erinnerungen und Zeilen im Papierkorb', async () => {
    const s = await setup(new Date('2027-05-10T00:00:00.000Z'), false);
    await db.dateReminder.create({
      data: {
        workspaceId: s.ws.id,
        rowId: s.row.id,
        propertyId: s.prop.id,
        userId: s.user.id,
        offset: 'at_event',
        timeZone: 'UTC',
      },
    });
    // 09:00 UTC fällig, aber erst 20 Uhr geprüft: zu spät, still übersprungen
    const r = await runReminders(db, new Date('2027-05-10T20:00:00.000Z'));
    expect(r.skipped).toBeGreaterThanOrEqual(1);
    expect(await inbox(s.user.id)).toHaveLength(0);

    await db.page.update({ where: { id: s.row.id }, data: { deletedAt: new Date() } });
    await db.dateReminder.updateMany({ where: { rowId: s.row.id }, data: { firedFor: null } });
    await runReminders(db, new Date('2027-05-10T09:01:00.000Z'));
    expect(await inbox(s.user.id)).toHaveLength(0);
    await s.cleanup();
  });
});
