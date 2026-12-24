'use client';

import type { SchoolGradesDto, TimetableDto } from '@jotion/shared';
import { subjectLabel } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Palmtree } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { pageHref } from '@/lib/format';
import { holidayOn, mergeLessons, minuteOf, schoolHours } from '@/lib/timetable';
import { addDays, localDay, weekStart } from '../database/views/dates';
import { StateBadge } from './lesson-details';
import {
  clock,
  colorVars,
  isBreakBlock,
  subjectMap,
  useHomeworkDone,
  useNow,
  useSchoolAgenda,
  useSchoolFormat,
  useSchoolGrades,
  useTimetable,
} from './use-school';

function Hint({ children }: { children: ReactNode }) {
  return <p className="px-1.5 py-3 text-[13px] text-fg-subtle">{children}</p>;
}
const Loading = () => <div className="h-20 animate-pulse rounded-md bg-hover" aria-busy="true" />;

const Dot = ({ color }: { color: string | undefined }) => (
  <span
    className="size-2 shrink-0 rounded-full"
    style={{ background: colorVars(color).fg }}
    aria-hidden
  />
);

/** Daten des nächsten Schultags (heute, solange noch etwas stattfindet) */
function useNextDay(areaId: string) {
  const now = useNow();
  const today = localDay(now);
  const week = weekStart(today);
  const base = useTimetable(areaId, week, addDays(week, 6));
  const day = base.data?.nextSchoolDay ?? null;
  const from = weekStart(day ?? today);
  const plan = useTimetable(base.data ? areaId : undefined, from, addDays(from, 6));
  const data: TimetableDto | undefined = plan.isPlaceholderData ? undefined : plan.data;
  const blocks = useMemo(
    () => mergeLessons((data?.lessons ?? []).filter((l) => l.day === day)),
    [data?.lessons, day],
  );
  const holiday = holidayOn(today, base.data?.holidays ?? []);
  return { now, today, day, data, blocks, holiday };
}

/**
 * Ein Satz zum Schultag: was gerade läuft und was danach kommt, wann es morgen losgeht oder wie
 * lange noch Ferien sind.
 */
export function SchoolNow({ areaId }: { areaId: string }) {
  const t = useTranslations('school');
  const fmt = useSchoolFormat();
  const { now, today, day, data, blocks, holiday } = useNextDay(areaId);
  if (!data) return <div className="h-6" aria-busy="true" />;
  const minute = minuteOf(now.toISOString());
  const held = blocks.filter((b) => b.state !== 'cancelled');
  const hours = schoolHours(blocks, isBreakBlock);
  const current = day === today ? held.find((b) => b.start <= minute && b.end > minute) : undefined;
  const next = day === today ? held.find((b) => b.start > minute) : undefined;
  const at = (b: (typeof held)[number]) => [b.title, b.lessons[0]!.room].filter(Boolean).join(', ');
  let main: string;
  let sub = '';
  if (!day || !held.length) main = holiday ? fmt.holiday(holiday) : t('nowNothing');
  else if (day === today && current) {
    main = t('nowRunning', { lesson: at(current), minutes: current.end - minute });
    sub = next
      ? t('nowThen', { time: clock(next.start), lesson: at(next) })
      : t('nowLast', { time: clock(current.end) });
  } else if (day === today && next) {
    main = t('nowNext', { time: clock(next.start), lesson: at(next) });
    if (hours) sub = t('nowEnd', { time: clock(hours.end) });
  } else {
    const first = held.find((b) => !isBreakBlock(b)) ?? held[0]!;
    const start = t('nowStart', {
      day: fmt.relative(day, today),
      time: clock(first.start),
      lesson: at(first),
    });
    if (holiday) {
      main = t('nowHoliday', {
        name: fmt.holiday(holiday),
        days: Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000),
      });
      sub = start;
    } else {
      main = start;
      if (hours) sub = t('nowEnd', { time: clock(hours.end) });
    }
  }
  const cancelled = blocks.filter((b) => b.state === 'cancelled').map((b) => b.title);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-[14px]" data-testid="school-now">
      {holiday && day !== today && <Palmtree className="size-4 text-[var(--c-green)]" />}
      <span className="font-semibold">{main}</span>
      {sub && <span className="text-fg-muted">{sub}</span>}
      {cancelled.length > 0 && (
        <span className="text-[var(--c-red)]">
          {t('nowCancelled', { lessons: [...new Set(cancelled)].join(', ') })}
        </span>
      )}
    </p>
  );
}

/** Karte "Schultag": die Stunden von heute oder des nächsten Schultags als Liste */
export function SchoolDayCard({ ws, areaId }: { ws: string; areaId: string }) {
  const t = useTranslations('school');
  const { now, today, day, data, blocks } = useNextDay(areaId);
  const fmt = useSchoolFormat();
  if (!data) return <Loading />;
  const subjects = subjectMap(data.subjects);
  const minute = minuteOf(now.toISOString());
  return (
    <div data-testid="school-day">
      <div className="px-1.5 pb-1.5">
        <SchoolNow areaId={areaId} />
      </div>
      {day && (
        <p className="px-1.5 pb-0.5 text-[12px] font-medium text-fg-subtle">
          {day === today ? t('today') : fmt.relative(day, today)}
        </p>
      )}
      <ul>
        {blocks.map((b) => {
          const active = day === today && b.start <= minute && b.end > minute;
          const past = day === today && b.end <= minute;
          const homework = b.lessons.flatMap((l) => l.homework).filter((h) => !h.done);
          return (
            <li key={b.id}>
              <Link
                href={pageHref(ws, b.id)}
                className={cn(
                  'flex min-h-8 items-center gap-2 rounded-md px-1.5 py-1 text-[14px] hover:bg-hover',
                  active && 'bg-active',
                  past && 'opacity-50',
                )}
                data-testid="school-day-lesson"
              >
                <span className="w-10 shrink-0 text-[12px] text-fg-muted tabular-nums">
                  {clock(b.start)}
                </span>
                <Dot color={b.subjectId ? subjects.get(b.subjectId)?.color : undefined} />
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate',
                    b.state === 'cancelled' && 'text-fg-subtle line-through',
                  )}
                >
                  {b.title}
                  {homework.length > 0 && (
                    <span className="ml-2 text-[12px] text-fg-muted">
                      {homework.map((h) => h.title).join(', ')}
                    </span>
                  )}
                </span>
                <StateBadge state={b.state === 'note' ? 'normal' : b.state} />
                <span className="shrink-0 text-[12px] text-fg-muted">{b.lessons[0]!.room}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Karte "Hausaufgaben": offene Aufgaben nach Fälligkeit, gleich abhakbar */
export function HomeworkCard({ ws, areaId }: { ws: string; areaId: string }) {
  const t = useTranslations('school');
  const fmt = useSchoolFormat();
  const q = useSchoolAgenda(areaId);
  const done = useHomeworkDone(q.data);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const today = localDay(new Date());
  if (!q.data) return <Loading />;
  const subjects = subjectMap(q.data.subjects);
  if (!q.data.homework.length) return <Hint>{t('noHomework')}</Hint>;
  return (
    <ul data-testid="school-homework">
      {q.data.homework.map((h) => {
        const off = ticked.has(h.id);
        const subject = h.subjectId ? subjects.get(h.subjectId) : undefined;
        return (
          <li
            key={h.id}
            className="flex min-h-9 items-center gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
            data-testid="school-homework-item"
          >
            <input
              type="checkbox"
              checked={off}
              disabled={!q.data.canEdit || !q.data.doneProperty || off}
              onChange={() => {
                setTicked((s) => new Set(s).add(h.id));
                done.mutate(
                  { id: h.id, done: true },
                  {
                    onError: () =>
                      setTicked((s) => {
                        const n = new Set(s);
                        n.delete(h.id);
                        return n;
                      }),
                  },
                );
              }}
              aria-label={t('markDone', { title: h.title })}
              className="size-4 shrink-0 accent-[var(--accent)] touch:size-5"
              data-testid="school-homework-done"
            />
            <Link href={pageHref(ws, h.id)} className="min-w-0 flex-1">
              <span
                className={cn('block truncate text-[14px]', off && 'text-fg-subtle line-through')}
              >
                {h.title || t('homeworkTitle')}
              </span>
              {subject && (
                <span className="flex items-center gap-1.5 text-[12px] text-fg-muted">
                  <Dot color={subject.color} />
                  <span className="truncate">{subject.title}</span>
                </span>
              )}
            </Link>
            {h.due && (
              <span
                className={cn(
                  'shrink-0 text-[12px]',
                  h.due < today ? 'font-medium text-[var(--c-red)]' : 'text-fg-muted',
                )}
              >
                {fmt.relative(h.due, today)}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Karte "Klausuren": kommende Termine mit Tagen bis dahin */
export function ExamsCard({ ws, areaId }: { ws: string; areaId: string }) {
  const t = useTranslations('school');
  const fmt = useSchoolFormat();
  const q = useSchoolAgenda(areaId);
  const today = localDay(new Date());
  if (!q.data) return <Loading />;
  const subjects = subjectMap(q.data.subjects);
  if (!q.data.exams.length) return <Hint>{t('noExams')}</Hint>;
  return (
    <ul data-testid="school-exams">
      {q.data.exams.map((e) => {
        const subject = e.subjectId ? subjects.get(e.subjectId) : undefined;
        const days = Math.round((Date.parse(e.day) - Date.parse(today)) / 86_400_000);
        return (
          <li key={e.id}>
            <Link
              href={pageHref(ws, e.id)}
              className="flex min-h-9 items-center gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
              data-testid="school-exam-item"
            >
              <Dot color={subject?.color} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px]">{e.title}</span>
                <span className="block truncate text-[12px] text-fg-muted">
                  {[
                    fmt.day(e.day, { weekday: 'short', day: 'numeric', month: 'numeric' }),
                    e.start ? clock(minuteOf(e.start)) : '',
                    e.topics,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <span
                className={cn(
                  'shrink-0 rounded px-1.5 text-[12px] leading-5',
                  days <= 7
                    ? 'bg-[var(--cb-red)] font-medium text-[var(--c-red)]'
                    : 'text-fg-muted',
                )}
              >
                {days === 0 ? t('today') : days === 1 ? t('tomorrow') : t('inDays', { days })}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Karte "Noten": Schnitt je Fach */
export function GradesCard({ ws, areaId }: { ws: string; areaId: string }) {
  const t = useTranslations('school');
  const q = useSchoolGrades(areaId);
  const agenda = useSchoolAgenda(areaId);
  if (q.isError) return <Hint>{t('noGrades')}</Hint>;
  if (!q.data) return <Loading />;
  const graded = (q.data as SchoolGradesDto).subjects.filter((s) => s.average !== null);
  if (!graded.length) return <Hint>{t('noGradesHint')}</Hint>;
  const subjects = subjectMap(agenda.data?.subjects);
  return (
    <div data-testid="school-grades-card">
      <p className="px-1.5 pb-1 text-[22px] font-semibold tabular-nums">
        {q.data.average?.toFixed(2)}
        <span className="ml-2 text-[12px] font-normal text-fg-muted">{t('average')}</span>
      </p>
      <ul>
        {graded.map((s) => (
          <li key={s.subjectId}>
            <Link
              href={pageHref(ws, s.subjectId)}
              className="flex h-8 items-center gap-2 rounded-md px-1.5 text-[14px] hover:bg-hover"
            >
              <Dot color={subjects.get(s.subjectId)?.color} />
              <span className="min-w-0 flex-1 truncate">{subjectLabel(s.title)}</span>
              <span className="text-[12px] text-fg-subtle">{t('gradeCount', { n: s.count })}</span>
              <span className="w-10 text-right font-medium tabular-nums">
                {s.average!.toFixed(2)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
