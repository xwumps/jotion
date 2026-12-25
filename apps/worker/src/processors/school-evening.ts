import type { PrismaClient } from '@jotion/db';
import { LESSON_STATUS } from '@jotion/integrations';
import { addDays, dayInZone, safeTimeZone, zonedTime } from '@jotion/query';
import type { PushSender } from './push';

interface AreaRow {
  id: string;
  workspace_id: string;
  page_id: string;
  databases: Record<string, string>;
  properties: Record<string, Record<string, string>>;
  user_id: string;
  locale: string | null;
}

interface Lesson {
  title: string;
  start: Date;
  end: Date | null;
  status: string | null;
}

/**
 * Vorschau am Abend: Beginn und Ende des nächsten Tages, Änderungen, Klausuren und offene
 * Hausaufgaben als eine Push-Nachricht. Nur wenn morgen Stunden im Plan stehen, je Tag höchstens
 * einmal, an die Person, die den Bereich angelegt hat.
 */
export async function runSchoolEvening(
  db: PrismaClient,
  now: Date,
  push: PushSender,
  timeZone = 'UTC',
): Promise<{ sent: number }> {
  const tz = safeTimeZone(timeZone);
  const today = dayInZone(now.getTime(), tz);
  const tomorrow = addDays(today, 1);
  const hour = Math.floor((now.getTime() - zonedTime(today, 0, 0, tz)) / 3_600_000);
  // Das UPDATE vergibt den Tag: gleichzeitig laufende Worker senden nicht doppelt
  const areas = await db.$queryRaw<AreaRow[]>`
    UPDATE school_areas a SET evening_day = ${today}::date
      FROM pages root, users u, workspace_members m
     WHERE root.id = a.page_id AND root.deleted_at IS NULL
       AND u.id = root.created_by_id AND u.disabled_at IS NULL
       AND m.workspace_id = a.workspace_id AND m.user_id = u.id
       AND a.evening_hour <= ${hour}
       AND (a.evening_day IS NULL OR a.evening_day < ${today}::date)
    RETURNING a.id::text, a.workspace_id::text, a.page_id::text, a.databases, a.properties,
              u.id::text AS user_id, u.locale`;
  const from = new Date(zonedTime(tomorrow, 0, 0, tz));
  const to = new Date(zonedTime(addDays(tomorrow, 1), 0, 0, tz));
  // Ganztägige Angaben stehen als Mitternacht UTC in der Datenbank
  const day = new Date(`${tomorrow}T00:00:00Z`);
  let sent = 0;
  for (const area of areas) {
    const { lessons: lessonsDb, exams: examsDb, homework: homeworkDb } = area.databases;
    const { lessons: lp, exams: ep, homework: hp } = area.properties;
    if (!lessonsDb || !lp?.date) continue;
    const lessons = await db.$queryRaw<Lesson[]>`
      SELECT p.title, d.v_date_start AS start, d.v_date_end AS end,
             (SELECT o->>'name'
                FROM property_values s
                JOIN db_properties sp ON sp.id = s.property_id
                CROSS JOIN LATERAL jsonb_array_elements(COALESCE(sp.config->'options', '[]'::jsonb)) o
               WHERE s.row_id = p.id AND s.property_id = ${lp.status ?? null}::uuid
                 AND o->>'id' = ANY(s.v_option_ids::text[])
               LIMIT 1) AS status
        FROM pages p
        JOIN property_values d ON d.row_id = p.id AND d.property_id = ${lp.date}::uuid
       WHERE p.database_id = ${lessonsDb}::uuid AND p.deleted_at IS NULL
         AND d.v_date_has_time AND d.v_date_start >= ${from} AND d.v_date_start < ${to}
         AND jotion_level_rank(jotion_page_level(p.path, p.scope, p.owner_id, p.workspace_id,
                                                 ${area.user_id}::uuid)) >= 1
       ORDER BY d.v_date_start, p.title
       LIMIT 50`;
    if (!lessons.length) continue;
    const titles = async (database?: string, date?: string, done?: string) => {
      if (!database || !date) return [];
      const rows = await db.$queryRaw<{ title: string }[]>`
        SELECT p.title
          FROM pages p
          JOIN property_values d ON d.row_id = p.id AND d.property_id = ${date}::uuid
         WHERE p.database_id = ${database}::uuid AND p.deleted_at IS NULL AND p.title <> ''
           AND ((d.v_date_has_time AND d.v_date_start >= ${from} AND d.v_date_start < ${to})
                OR (d.v_date_has_time IS NOT TRUE AND d.v_date_start = ${day}))
           AND NOT EXISTS (SELECT 1 FROM property_values c
                            WHERE c.row_id = p.id AND c.property_id = ${done ?? null}::uuid
                              AND c.v_bool)
           AND jotion_level_rank(jotion_page_level(p.path, p.scope, p.owner_id, p.workspace_id,
                                                   ${area.user_id}::uuid)) >= 1
         ORDER BY p.title
         LIMIT 5`;
      return rows.map((r) => r.title);
    };
    const message = eveningMessage(
      {
        lessons,
        exams: await titles(examsDb, ep?.date),
        homework: await titles(homeworkDb, hp?.due, hp?.done),
      },
      (area.locale ?? 'de').startsWith('de'),
      tz,
    );
    sent += await push(area.user_id, {
      ...message,
      url: `/w/${area.workspace_id}/p/${area.page_id}`,
      tag: `school-evening-${area.id}`,
    }).catch(() => 0);
  }
  return { sent };
}

/** "Morgen: 09:50 bis 13:10" mit den Fächern, dann Entfall, Änderungen, Klausuren, Hausaufgaben */
export function eveningMessage(
  data: { lessons: Lesson[]; exams: string[]; homework: string[] },
  de: boolean,
  timeZone: string,
): { title: string; body: string } {
  const time = new Intl.DateTimeFormat(de ? 'de-DE' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });
  const names = (list: Lesson[]) => [...new Set(list.map((l) => l.title).filter(Boolean))];
  const held = data.lessons.filter((l) => l.status !== LESSON_STATUS.cancelled);
  const having = (status: string) => names(data.lessons.filter((l) => l.status === status));
  const title = held.length
    ? `${de ? 'Morgen' : 'Tomorrow'}: ${time.format(held[0]!.start)} ${de ? 'bis' : 'to'} ${time.format(
        Math.max(...held.map((l) => (l.end ?? l.start).getTime())),
      )}`
    : de
      ? 'Morgen fällt alles aus'
      : 'Everything is cancelled tomorrow';
  const line = (label: string, items: string[]) =>
    items.length ? `${label}: ${items.join(', ')}` : '';
  const body = [
    names(held).join(', '),
    line(de ? 'Entfall' : 'Cancelled', having(LESSON_STATUS.cancelled)),
    line(de ? 'Vertretung' : 'Substitution', having(LESSON_STATUS.substitution)),
    line(de ? 'Anderer Raum' : 'Room change', having(LESSON_STATUS.roomChange)),
    line(de ? 'Klausur' : 'Exam', data.exams),
    line(de ? 'Noch offen' : 'Still open', data.homework),
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 500);
  return { title, body };
}
