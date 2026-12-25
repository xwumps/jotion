'use client';

import {
  abiResult,
  abiTerms,
  bestCourses,
  schoolTerm,
  type AbiDto,
  type GradesDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Check, Info, Plus, Sparkles, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { filledCourses, termPoints } from '@/lib/grade-stats';
import { dayKey } from '../../ui/date-picker';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Select } from '../../ui/select';
import { Tooltip } from '../../ui/tooltip';
import { card, cardTitle } from './subject-detail';
import { secondary, useGradeFormat, type GradesApi } from './use-grades';

type Course = AbiDto['courses'][number];
const NONE = [null, null, null, null];
const ALL = [true, true, true, true];
const newCourse = (name: string, subjectId: string | null): Course => ({
  subjectId,
  name,
  advanced: false,
  points: NONE,
  used: ALL,
});

function initial(data: GradesDto): AbiDto {
  return {
    start: schoolTerm(dayKey(new Date())).schoolYear,
    courses: data.subjects
      .filter((s) => s.counts)
      .slice(0, 24)
      .map((s) => newCourse(s.name, s.id)),
    exams: Array.from({ length: 5 }, () => ({ name: '', points: null })),
  };
}

/** Leeres Feld ist null, sonst ganze Punkte von 0 bis 15 */
const readPoints = (text: string) =>
  /^\d+$/.test(text.trim()) ? Math.min(15, Number(text.trim())) : null;

const cell =
  'h-9 w-full rounded-md bg-transparent text-center text-[14px] tabular-nums outline-none placeholder:text-fg-subtle hover:bg-hover focus:bg-hover focus:ring-2 focus:ring-accent/40 touch:h-11 touch:text-[16px]';

/** Schätzung der Abiturnote aus Kursen (Block I) und Prüfungen (Block II) */
export function AbiView({ data, api }: { data: GradesDto; api: GradesApi }) {
  const t = useTranslations('grades.abi');
  const fmt = useGradeFormat('0-15');
  const [abi, setAbi] = useState(() => data.abi ?? initial(data));
  const [max, setMax] = useState(36);

  // Kurz nach der letzten Eingabe speichern, beim Verlassen sofort
  const pending = useRef<AbiDto | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { mutate } = api.profile;
  const { patch } = api;
  const flush = useRef(() => {});
  flush.current = () => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    const value = pending.current;
    pending.current = null;
    patch((d) => ({ ...d, abi: value }));
    mutate({ abi: value });
  };
  useEffect(() => () => flush.current(), []);
  const change = (next: AbiDto) => {
    setAbi(next);
    // Ein Kurs ohne Namen lässt sich nicht speichern und wartet auf den nächsten Buchstaben
    pending.current = next.courses.every((c) => c.name.trim()) ? next : null;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush.current(), 600);
  };
  const setCourse = (i: number, v: Partial<Course>) =>
    change({ ...abi, courses: abi.courses.map((c, n) => (n === i ? { ...c, ...v } : c)) });

  const courses = filledCourses(data, abi);
  const result = abiResult({ courses, exams: abi.exams });
  const terms = abiTerms(abi.start);
  const thisYear = Number(schoolTerm(dayKey(new Date())).schoolYear.slice(0, 4));
  const starts = [-2, -1, 0, 1, 2].map((n) => abiTerms(`${thisYear + n}`)[0]!.slice(0, 7));
  if (!starts.includes(abi.start)) starts.push(abi.start);
  const missing = data.subjects.filter((s) => !abi.courses.some((c) => c.subjectId === s.id));

  return (
    <div data-testid="abi">
      <section className="grid gap-5 rounded-2xl bg-[color-mix(in_srgb,var(--c-green)_7%,transparent)] p-5 sm:grid-cols-[190px_1fr]">
        <div>
          <p className="text-[13px] text-fg-muted">{t('estimate')}</p>
          <p
            className="mt-1 text-[52px] font-semibold leading-none tracking-tight tabular-nums"
            data-testid="abi-grade"
          >
            {result?.grade != null ? fmt.oneDigit(result.grade) : '-'}
          </p>
          <p className="mt-2 text-[13px] tabular-nums text-fg-muted" data-testid="abi-points">
            {t('points', { points: result?.total ?? 0 })}
          </p>
        </div>
        <div className="flex flex-col justify-center gap-4">
          <Block label={t('block1')} value={result?.block1 ?? 0} max={600} min={200} />
          <Block label={t('block2')} value={result?.block2 ?? 0} max={300} min={100} />
        </div>
        {result && (
          <ul
            className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] sm:col-span-2"
            data-testid="abi-checks"
          >
            <Rule ok={result.block1 >= 200}>{t('rule1')}</Rule>
            <Rule ok={result.block2 >= 100}>{t('rule2')}</Rule>
            <Rule ok={result.weak <= Math.floor(result.courses * 0.2)}>
              {t('ruleWeak', { weak: result.weak, max: Math.floor(result.courses * 0.2) })}
            </Rule>
            <Rule ok={result.zero === 0}>{t('ruleZero')}</Rule>
          </ul>
        )}
      </section>
      <p className="mt-3 flex gap-2 px-1 text-[13px] text-fg-muted">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          {t('disclaimer')}
          {result && result.assumed > 0 && ` ${t('assumed', { count: result.assumed })}`}
        </span>
      </p>

      <section className={`${card} mt-5`}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className={cardTitle}>
            {t('courses')}
            <span className="ml-2 text-[13px] font-normal text-fg-muted" data-testid="abi-count">
              {t('courseCount', { count: result?.courses ?? 0 })}
            </span>
          </h3>
          <label className="flex items-center gap-2 text-[13px] text-fg-muted">
            {t('start')}
            <Select
              value={abi.start}
              onChange={(e) => change({ ...abi, start: e.target.value })}
              className={`${inputClass} !h-8 !w-auto touch:!h-10`}
              data-testid="abi-start"
            >
              {starts.sort().map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </label>
        </div>
        <p className="mb-3 text-[13px] text-fg-muted">{t('coursesHint')}</p>
        <div className="grid grid-cols-[1fr_repeat(4,minmax(0,52px))_28px] items-center gap-x-1 text-[12px] text-fg-subtle sm:grid-cols-[1fr_44px_repeat(4,64px)_28px]">
          <span className="hidden sm:block" />
          <span className="text-center max-sm:hidden">{t('advancedShort')}</span>
          <span className="sm:hidden" />
          {terms.map((term, i) => (
            <span key={term} className="text-center" title={term}>
              Q{i + 1}
            </span>
          ))}
          <span />
        </div>
        <ul>
          {abi.courses.map((c, i) => {
            const own = termPoints(data, c.subjectId, abi.start);
            return (
              <li
                key={i}
                className="grid grid-cols-[1fr_repeat(4,minmax(0,52px))_28px] items-center gap-x-1 border-t border-border py-1 sm:grid-cols-[1fr_44px_repeat(4,64px)_28px]"
                data-testid="abi-course"
                data-name={c.name}
              >
                <div className="flex min-w-0 items-center">
                  <input
                    value={c.name}
                    onChange={(e) => setCourse(i, { name: e.target.value })}
                    aria-label={t('courseName')}
                    placeholder={t('courseName')}
                    maxLength={120}
                    className="h-9 w-full min-w-0 truncate rounded-md bg-transparent px-1.5 text-[14px] outline-none hover:bg-hover focus:bg-hover touch:h-11"
                  />
                  <Advanced course={c} className="sm:hidden" onChange={(v) => setCourse(i, v)} />
                </div>
                <Advanced course={c} className="max-sm:hidden" onChange={(v) => setCourse(i, v)} />
                {c.points.map((p, n) => {
                  const shown = p ?? own[n]!;
                  const on = c.used[n]!;
                  return (
                    <div key={n} className="relative">
                      <input
                        value={p ?? ''}
                        inputMode="numeric"
                        maxLength={2}
                        placeholder={own[n] === null ? '' : String(own[n])}
                        aria-label={`${c.name}, Q${n + 1}`}
                        onChange={(e) =>
                          setCourse(i, {
                            points: c.points.map((x, k) =>
                              k === n ? readPoints(e.target.value) : x,
                            ),
                          })
                        }
                        className={cn(cell, 'bg-hover', !on && 'line-through opacity-40')}
                        data-testid={`abi-points-${n + 1}`}
                      />
                      {shown !== null && (
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={t(on ? 'drop' : 'use')}
                          title={t(on ? 'drop' : 'use')}
                          onClick={() =>
                            setCourse(i, { used: c.used.map((x, k) => (k === n ? !x : x)) })
                          }
                          className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full after:absolute after:-inset-1.5"
                          data-testid={`abi-use-${n + 1}`}
                        >
                          <span
                            className={cn(
                              'size-2 rounded-full border',
                              on
                                ? 'border-[var(--c-green)] bg-[var(--c-green)]'
                                : 'border-fg-subtle bg-bg',
                            )}
                          />
                        </button>
                      )}
                    </div>
                  );
                })}
                <IconButton
                  aria-label={t('removeCourse', { name: c.name })}
                  onClick={() => change({ ...abi, courses: abi.courses.filter((_, n) => n !== i) })}
                >
                  <X />
                </IconButton>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-1">
            {abi.courses.length < 24 && (
              <button
                type="button"
                className="flex h-8 items-center gap-1 rounded-md px-2 text-[14px] text-fg-muted hover:bg-hover touch:h-10"
                onClick={() =>
                  change({
                    ...abi,
                    courses: [
                      ...abi.courses,
                      missing[0]
                        ? newCourse(missing[0].name, missing[0].id)
                        : newCourse(t('newCourse'), null),
                    ],
                  })
                }
                data-testid="abi-add-course"
              >
                <Plus className="size-4" />
                {t('addCourse')}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={secondary}
              onClick={() => {
                const used = bestCourses(courses, max);
                change({
                  ...abi,
                  courses: abi.courses.map((c, i) => ({
                    ...c,
                    // Halbjahre ohne Punkte bleiben dabei, sobald es welche gibt
                    used: used[i]!.map((u, n) => u || courses[i]!.points[n] === null),
                  })),
                });
              }}
              data-testid="abi-best"
            >
              <Sparkles />
              {t('best')}
            </button>
            <Select
              value={String(max)}
              onChange={(e) => setMax(Number(e.target.value))}
              className={`${inputClass} !h-8 !w-[64px] touch:!h-10`}
              aria-label={t('maxCourses')}
            >
              {Array.from({ length: 13 }, (_, i) => 32 + i).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </div>
        </div>
      </section>

      <section className={`${card} mt-4`}>
        <h3 className={cardTitle}>{t('exams')}</h3>
        <p className="mb-3 mt-1 text-[13px] text-fg-muted">{t('examsHint')}</p>
        <ul className="grid gap-2 sm:grid-cols-5">
          {abi.exams.map((e, i) => {
            const set = (v: Partial<typeof e>) =>
              change({ ...abi, exams: abi.exams.map((x, n) => (n === i ? { ...x, ...v } : x)) });
            return (
              <li key={i} className="flex items-center gap-2 rounded-xl bg-hover p-2 sm:flex-col">
                <input
                  value={e.name}
                  onChange={(ev) => set({ name: ev.target.value })}
                  placeholder={t('exam', { number: i + 1 })}
                  aria-label={t('exam', { number: i + 1 })}
                  maxLength={120}
                  className="h-7 w-full min-w-0 rounded bg-transparent px-1 text-[13px] outline-none placeholder:text-fg-muted focus:bg-bg sm:text-center touch:h-10"
                />
                <input
                  value={e.points ?? ''}
                  onChange={(ev) => set({ points: readPoints(ev.target.value) })}
                  inputMode="numeric"
                  maxLength={2}
                  placeholder="-"
                  aria-label={t('examPoints', { number: i + 1 })}
                  className={cn(cell, 'max-w-16 bg-bg text-[18px] font-semibold')}
                  data-testid={`abi-exam-${i + 1}`}
                />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Advanced({
  course,
  className,
  onChange,
}: {
  course: Course;
  className?: string;
  onChange: (v: Partial<Course>) => void;
}) {
  const t = useTranslations('grades.abi');
  return (
    <Tooltip label={t('advanced')}>
      <button
        type="button"
        aria-pressed={course.advanced}
        aria-label={t('advanced')}
        onClick={() => onChange({ advanced: !course.advanced })}
        className={cn(
          'mx-auto h-6 shrink-0 rounded px-1.5 text-[12px] font-medium touch:h-9',
          course.advanced
            ? 'bg-[var(--c-green)] text-white'
            : 'text-fg-subtle hover:bg-hover hover:text-fg',
          className,
        )}
        data-testid={className?.includes('max-sm') ? 'abi-advanced' : undefined}
      >
        {t('advancedShort')}
      </button>
    </Tooltip>
  );
}

/** Erreichte Punkte eines Blocks, mit Strich an der Mindestpunktzahl */
function Block({
  label,
  value,
  max,
  min,
}: {
  label: string;
  value: number;
  max: number;
  min: number;
}) {
  return (
    <div>
      <div className="flex justify-between text-[13px]">
        <span className="text-fg-muted">{label}</span>
        <span className="tabular-nums">
          <span className="font-semibold">{value}</span>
          <span className="text-fg-subtle"> / {max}</span>
        </span>
      </div>
      <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--c-green)_18%,transparent)]">
        <div
          className="h-full rounded-full bg-[var(--c-green)] transition-[width] duration-500"
          style={{ width: `${(value / max) * 100}%` }}
        />
        <div
          className="absolute inset-y-0 w-0.5 bg-bg"
          style={{ left: `${(min / max) * 100}%` }}
          aria-hidden
        />
      </div>
    </div>
  );
}

function Rule({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5 text-fg-muted" data-ok={ok}>
      {ok ? (
        <Check className="size-4 text-[var(--c-green)]" />
      ) : (
        <X className="size-4 text-[var(--c-red)]" />
      )}
      {children}
    </li>
  );
}
