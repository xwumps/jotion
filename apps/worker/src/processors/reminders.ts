import type { PrismaClient } from '@jotion/db';
import { REMINDER_GRACE_MS, reminderFireAt, type ReminderOffset } from '@jotion/shared';
import type { PushSender } from './push';

export interface RemindersResult {
  sent: number;
  skipped: number;
}

interface DueRow {
  id: string;
  workspace_id: string;
  row_id: string;
  user_id: string;
  offset: ReminderOffset;
  time_zone: string;
  start: Date;
  has_time: boolean;
  property_name: string;
  title: string;
  locale: string | null;
  can_view: boolean;
}

/**
 * 1.3.6: Fällige Erinnerungen an Datumswerte verschicken. Je Erinnerung höchstens einmal pro
 * Datum (fired_for); ändert jemand das Datum, wird für das neue Datum wieder erinnert. Erinnert
 * wird nur, wer die Zeile noch sehen darf. Zustellung: Posteingang und Hinweis in der App.
 */
export async function runReminders(
  db: PrismaClient,
  now = new Date(),
  push?: PushSender,
): Promise<RemindersResult> {
  // Datum frühestens 1 Woche + 1 Tag im Voraus (längster Abstand), spätestens etwas in der Vergangenheit
  const rows = await db.$queryRaw<DueRow[]>`
    SELECT r.id::text, r.workspace_id::text, r.row_id::text, r.user_id::text, r.offset, r.time_zone,
           v.v_date_start AS start, COALESCE(v.v_date_has_time, false) AS has_time,
           prop.name AS property_name, p.title, u.locale,
           jotion_level_rank(jotion_page_level(p.path, p.scope, p.owner_id, p.workspace_id, r.user_id)) >= 1
             AS can_view
      FROM date_reminders r
      JOIN property_values v ON v.row_id = r.row_id AND v.property_id = r.property_id
      JOIN pages p ON p.id = r.row_id AND p.deleted_at IS NULL
      JOIN db_properties prop ON prop.id = r.property_id
      JOIN workspace_members m ON m.workspace_id = r.workspace_id AND m.user_id = r.user_id
      JOIN users u ON u.id = r.user_id AND u.disabled_at IS NULL
     WHERE v.v_date_start IS NOT NULL
       AND r.fired_for IS DISTINCT FROM v.v_date_start
       AND v.v_date_start BETWEEN ${new Date(now.getTime() - 2 * 86_400_000)}
                              AND ${new Date(now.getTime() + 9 * 86_400_000)}
     LIMIT 500`;
  let sent = 0;
  let skipped = 0;
  const pushes: DueRow[] = [];
  for (const r of rows) {
    const start = r.has_time ? r.start.toISOString() : r.start.toISOString().slice(0, 10);
    const fireAt = reminderFireAt(start, r.has_time, r.offset, r.time_zone);
    if (fireAt > now.getTime()) continue;
    const late = now.getTime() - fireAt > REMINDER_GRACE_MS;
    await db.$transaction(async (tx) => {
      // Gleichzeitig laufende Worker: nur wer den Eintrag umstellt, verschickt
      const claimed = await tx.dateReminder.updateMany({
        where: { id: r.id, OR: [{ firedFor: null }, { firedFor: { not: r.start } }] },
        data: { firedFor: r.start },
      });
      if (!claimed.count || late || !r.can_view) {
        skipped++;
        return;
      }
      const n = await tx.notification.create({
        data: {
          workspaceId: r.workspace_id,
          userId: r.user_id,
          type: 'reminder',
          pageId: r.row_id,
          payload: { excerpt: r.property_name, start, hasTime: r.has_time },
        },
      });
      await tx.changeEvent.create({
        data: {
          workspaceId: r.workspace_id,
          type: 'notification.created',
          entityId: n.id,
          actorId: null,
          audienceUserId: r.user_id,
          payload: {
            kind: 'reminder',
            pageId: r.row_id,
            title: r.title,
            start,
            hasTime: r.has_time,
          },
        },
      });
      sent++;
      pushes.push(r);
    });
  }
  // Push erst nach dem Speichern; ein Fehler beim Push-Dienst hält nichts auf
  if (push)
    for (const r of pushes) {
      const de = (r.locale ?? 'de').startsWith('de');
      const start = r.start.toISOString();
      const when = new Intl.DateTimeFormat(de ? 'de-DE' : 'en-US', {
        dateStyle: 'medium',
        ...(r.has_time
          ? { timeStyle: 'short', timeZone: safeZone(r.time_zone) }
          : { timeZone: 'UTC' }),
      }).format(new Date(start));
      await push(r.user_id, {
        title: `${de ? 'Erinnerung' : 'Reminder'}: ${r.title || (de ? 'Ohne Titel' : 'Untitled')}`,
        body: `${r.property_name} · ${when}`,
        url: `/w/${r.workspace_id}/p/${r.row_id}`,
        tag: `reminder-${r.id}`,
      }).catch(() => 0);
    }
  return { sent, skipped };
}

function safeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}
