import type { LessonState, SchoolHolidayDto, TimetableLessonDto } from '@jotion/shared';

/** Stundenplan: Doppelstunden zusammenfassen und Stunden eines Tages anordnen. */

/** Bis zu dieser Pause (Minuten) gelten zwei gleiche Stunden als Doppelstunde */
const MERGE_GAP = 10;

/** Eine oder mehrere aufeinanderfolgende Stunden, die zusammen angezeigt werden */
export interface LessonBlock {
  /** Erste Stunde (Seite, die sich öffnet) */
  id: string;
  lessons: TimetableLessonDto[];
  title: string;
  subjectId: string | null;
  state: LessonState;
  day: string;
  /** Minuten seit Mitternacht (Ortszeit im Browser) */
  start: number;
  end: number;
}

/** Lage im Tag in Prozent */
export interface Placement {
  left: number;
  width: number;
}
export type PlacedBlock = LessonBlock & Placement;

export function minuteOf(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

const signature = (l: TimetableLessonDto) =>
  [l.title, l.subjectId, l.state, l.teacher, l.room, l.substitution, l.info].join('\u0000');

/** Gleiche, direkt aufeinanderfolgende Stunden (auch mit kurzer Pause) zu einem Block */
export function mergeLessons(lessons: TimetableLessonDto[]): LessonBlock[] {
  const out: LessonBlock[] = [];
  for (const l of [...lessons].sort((a, b) => a.start.localeCompare(b.start))) {
    const start = minuteOf(l.start);
    const minutes = (Date.parse(l.end) - Date.parse(l.start)) / 60_000;
    const end = Math.min(24 * 60, start + minutes);
    const prev = out.findLast(
      (b) =>
        b.day === l.day &&
        signature(b.lessons[0]!) === signature(l) &&
        start >= b.end &&
        start - b.end <= MERGE_GAP,
    );
    if (prev) {
      prev.lessons.push(l);
      prev.end = end;
    } else
      out.push({
        id: l.id,
        lessons: [l],
        title: l.title,
        subjectId: l.subjectId,
        state: l.state,
        day: l.day,
        start,
        end,
      });
  }
  return out;
}

/** Entfallene Stunden bekommen neben ihrem Ersatz nur einen schmalen Streifen */
const CANCELLED_WEIGHT = 0.4;

/** Blöcke eines Tages nebeneinander legen, wo sie sich überschneiden */
export function placeBlocks<T extends { start: number; end: number; state?: LessonState }>(
  blocks: T[],
): (T & Placement)[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: (T & Placement)[] = [];
  let cluster: T[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes: T[][] = [];
    // Was stattfindet zuerst (links), Entfall danach
    const order = [...cluster].sort(
      (a, b) =>
        Number(a.state === 'cancelled') - Number(b.state === 'cancelled') || a.start - b.start,
    );
    for (const b of order) {
      const lane = lanes.find(
        (l) =>
          (l[0]!.state === 'cancelled') === (b.state === 'cancelled') &&
          l.every((x) => x.end <= b.start || x.start >= b.end),
      );
      if (lane) lane.push(b);
      else lanes.push([b]);
    }
    const mixed = lanes.some((l) => l[0]!.state !== 'cancelled');
    const weights = lanes.map((l) => (mixed && l[0]!.state === 'cancelled' ? CANCELLED_WEIGHT : 1));
    const total = weights.reduce((s, w) => s + w, 0);
    let left = 0;
    lanes.forEach((lane, i) => {
      const width = (weights[i]! / total) * 100;
      for (const b of lane) out.push({ ...b, left, width });
      left += width;
    });
    cluster = [];
  };
  for (const b of sorted) {
    if (cluster.length && b.start >= clusterEnd) flush();
    clusterEnd = cluster.length ? Math.max(clusterEnd, b.end) : b.end;
    cluster.push(b);
  }
  if (cluster.length) flush();
  return out;
}

/** Freier Tag: die längsten Ferien, die ihn enthalten */
export function holidayOn(day: string, holidays: SchoolHolidayDto[]): SchoolHolidayDto | undefined {
  return holidays
    .filter((h) => h.start <= day && h.end >= day)
    .sort(
      (a, b) => Date.parse(b.end) - Date.parse(b.start) - (Date.parse(a.end) - Date.parse(a.start)),
    )[0];
}

/** Beginn und Schluss eines Schultags ohne Entfall; Pausen und Mittagessen zählen am Rand nicht */
export function schoolHours(
  blocks: LessonBlock[],
  isBreak: (b: LessonBlock) => boolean,
): { start: number; end: number } | null {
  const held = blocks.filter((b) => b.state !== 'cancelled' && !isBreak(b));
  if (!held.length) return null;
  return {
    start: Math.min(...held.map((b) => b.start)),
    end: Math.max(...held.map((b) => b.end)),
  };
}
