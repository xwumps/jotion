import type { PrismaClient } from '@jotion/db';
import { LESSON_STATUS } from '@jotion/integrations';
import { SCHOOL_NOTICE_AHEAD_MS } from '@jotion/shared';
import type { PushSender } from './push';

export interface SchoolNoticesResult {
  sent: number;
  /** Still erfasst (erster Lauf, keine Leserechte oder Hinweise aus) */
  recorded: number;
}

/** Diese Status lösen einen Hinweis aus */
const NOTICE_STATUSES: string[] = [
  LESSON_STATUS.cancelled,
  LESSON_STATUS.substitution,
  LESSON_STATUS.roomChange,
];

interface AreaRow {
  id: string;
  workspace_id: string;
  databases: Record<string, string>;
  properties: Record<string, Record<string, string>>;
  notices_since: Date | null;
  user_id: string;
  locale: string | null;
}

interface LessonRow {
  id: string;
  title: string;
  start: Date;
  has_time: boolean;
  status: string;
  can_view: boolean;
}

/**
 * Bereich Schule: neue Einträge "Entfall", "Vertretung" und "Raumänderung" in den kommenden
 * sieben Tagen melden (Posteingang, Hinweis in der App, Push). Je Stunde und Status höchstens
 * ein Hinweis (school_notices). Beim ersten Lauf eines Bereichs wird nur erfasst, was schon im
 * Plan steht, damit das Anlegen keine Flut an Hinweisen auslöst. Empfänger ist, wer den Bereich
 * angelegt hat, solange er Mitglied ist und die Stunde sehen darf.
 */
export async function runSchoolNotices(
  db: PrismaClient,
  now = new Date(),
  push?: PushSender,
  timeZone = 'UTC',
): Promise<SchoolNoticesResult> {
  const areas = await db.$queryRaw<AreaRow[]>`
    SELECT a.id::text, a.workspace_id::text, a.databases, a.properties, a.notices_since,
           root.created_by_id::text AS user_id, u.locale
      FROM school_areas a
      JOIN pages root ON root.id = a.page_id AND root.deleted_at IS NULL
      JOIN workspace_members m ON m.workspace_id = a.workspace_id AND m.user_id = root.created_by_id
      JOIN users u ON u.id = root.created_by_id AND u.disabled_at IS NULL
     WHERE a.notify`;
  let sent = 0;
  let recorded = 0;
  const pushes: { userId: string; title: string; body: string; url: string; tag: string }[] = [];
  for (const area of areas) {
    const lessonsDb = area.databases.lessons;
    const props = area.properties.lessons ?? {};
    if (!lessonsDb || !props.status || !props.date) continue;
    const silent = !area.notices_since;
    const lessons = await db.$queryRaw<LessonRow[]>`
      SELECT p.id::text, p.title, d.v_date_start AS start,
             COALESCE(d.v_date_has_time, false) AS has_time, o->>'name' AS status,
             jotion_level_rank(jotion_page_level(p.path, p.scope, p.owner_id, p.workspace_id,
                                                 ${area.user_id}::uuid)) >= 1 AS can_view
        FROM pages p
        JOIN property_values d ON d.row_id = p.id AND d.property_id = ${props.date}::uuid
        JOIN property_values s ON s.row_id = p.id AND s.property_id = ${props.status}::uuid
        JOIN db_properties sp ON sp.id = s.property_id
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(sp.config->'options', '[]'::jsonb)) o
       WHERE p.database_id = ${lessonsDb}::uuid AND p.deleted_at IS NULL
         AND o->>'id' = ANY(s.v_option_ids::text[])
         AND o->>'name' = ANY(${NOTICE_STATUSES}::text[])
         AND d.v_date_start BETWEEN ${now} AND ${new Date(now.getTime() + SCHOOL_NOTICE_AHEAD_MS)}
         AND NOT EXISTS (SELECT 1 FROM school_notices n
                          WHERE n.area_id = ${area.id}::uuid AND n.row_id = p.id
                            AND n.status = o->>'name')
       ORDER BY d.v_date_start
       LIMIT 200`;
    const details = await lessonDetails(
      db,
      lessons.map((l) => l.id),
      props,
    );
    const de = (area.locale ?? 'de').startsWith('de');
    for (const l of lessons) {
      const excerpt = describe(l.status, details.get(l.id) ?? {}, de);
      const start = l.has_time ? l.start.toISOString() : l.start.toISOString().slice(0, 10);
      await db.$transaction(async (tx) => {
        // Gleichzeitig laufende Worker: nur wer den Eintrag anlegt, meldet
        const claimed = await tx.$executeRaw`
          INSERT INTO school_notices (id, area_id, row_id, status)
          VALUES (gen_random_uuid(), ${area.id}::uuid, ${l.id}::uuid, ${l.status})
          ON CONFLICT (area_id, row_id, status) DO NOTHING`;
        if (!claimed || silent || !l.can_view) {
          recorded++;
          return;
        }
        const n = await tx.notification.create({
          data: {
            workspaceId: area.workspace_id,
            userId: area.user_id,
            type: 'school',
            pageId: l.id,
            payload: { excerpt, start, hasTime: l.has_time, status: l.status },
          },
        });
        await tx.changeEvent.create({
          data: {
            workspaceId: area.workspace_id,
            type: 'notification.created',
            entityId: n.id,
            actorId: null,
            audienceUserId: area.user_id,
            payload: {
              kind: 'school',
              pageId: l.id,
              title: l.title,
              status: l.status,
              excerpt,
              start,
              hasTime: l.has_time,
            },
          },
        });
        sent++;
        const when = new Intl.DateTimeFormat(de ? 'de-DE' : 'en-US', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          ...(l.has_time
            ? { hour: '2-digit', minute: '2-digit', timeZone: safeZone(timeZone) }
            : { timeZone: 'UTC' }),
        }).format(l.start);
        pushes.push({
          userId: area.user_id,
          title: `${l.status}: ${l.title || (de ? 'Stunde' : 'Lesson')}`,
          body: [when, excerpt.split(' · ').slice(1).join(' · ')].filter(Boolean).join(' · '),
          url: `/w/${area.workspace_id}/p/${l.id}`,
          tag: `school-${l.id}`,
        });
      });
    }
    if (silent) await db.schoolArea.update({ where: { id: area.id }, data: { noticesSince: now } });
  }
  // Push erst nach dem Speichern; ein Fehler beim Push-Dienst hält nichts auf
  if (push)
    for (const p of pushes)
      await push(p.userId, { title: p.title, body: p.body, url: p.url, tag: p.tag }).catch(() => 0);
  return { sent, recorded };
}

type Details = Partial<
  Record<'teacher' | 'room' | 'originalTeacher' | 'originalRoom' | 'substitution' | 'info', string>
>;
const DETAIL_REFS = [
  'teacher',
  'room',
  'originalTeacher',
  'originalRoom',
  'substitution',
  'info',
] as const;

async function lessonDetails(
  db: PrismaClient,
  rowIds: string[],
  props: Record<string, string>,
): Promise<Map<string, Details>> {
  const out = new Map<string, Details>();
  const byProp = new Map<string, (typeof DETAIL_REFS)[number]>();
  for (const ref of DETAIL_REFS) if (props[ref]) byProp.set(props[ref], ref);
  if (!rowIds.length || !byProp.size) return out;
  const values = await db.propertyValue.findMany({
    where: { rowId: { in: rowIds }, propertyId: { in: [...byProp.keys()] } },
    select: { rowId: true, propertyId: true, vText: true },
  });
  for (const v of values) {
    const ref = byProp.get(v.propertyId);
    const text = v.vText?.trim();
    if (!ref || !text) continue;
    const d = out.get(v.rowId) ?? {};
    d[ref] = text;
    out.set(v.rowId, d);
  }
  return out;
}

/** "Vertretung · Herr B statt Frau A · Text" (nur was bekannt ist) */
export function describe(status: string, d: Details, de: boolean): string {
  const instead = de ? 'statt' : 'instead of';
  const swap = (now?: string, before?: string) =>
    now && before && now !== before ? `${now} ${instead} ${before}` : (now ?? '');
  const parts: string[] = [status];
  if (status === LESSON_STATUS.substitution) parts.push(swap(d.teacher, d.originalTeacher));
  if (status === LESSON_STATUS.roomChange || (status !== LESSON_STATUS.cancelled && d.originalRoom))
    parts.push(swap(d.room, d.originalRoom));
  parts.push(d.substitution ?? '', status === LESSON_STATUS.cancelled ? (d.info ?? '') : '');
  return [...new Set(parts.filter(Boolean))].join(' · ').slice(0, 300);
}

function safeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}
