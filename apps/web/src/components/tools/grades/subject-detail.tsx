'use client';

import {
  GRADE_STEPS,
  gradeRange,
  neededFor,
  reaches,
  type GradeDto,
  type GradeKind,
  type GradesDto,
} from '@jotion/shared';
import { ArrowLeft, Plus, Settings2, Target, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { averageTrend, gradeStats, type SubjectStats } from '@/lib/grade-stats';
import { colorVars } from '../../school/use-school';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Select } from '../../ui/select';
import { Segmented } from '../charts/segmented';
import { TrendChart } from '../charts/trend-chart';
import { GradePicker, useKindOptions, WeightPicker } from './grade-dialog';
import { primary, useGradeFormat, type GradesApi } from './use-grades';

export const card = 'rounded-2xl border border-border p-4 sm:p-5';
export const cardTitle = 'text-[14px] font-semibold';

export function SubjectDetail({
  data,
  stats,
  term,
  termLabel,
  back,
  api,
  onAdd,
  onEdit,
  onSettings,
}: {
  data: GradesDto;
  stats: SubjectStats;
  term: string;
  termLabel: string;
  back: string;
  api: GradesApi;
  onAdd: () => void;
  onEdit: (g: GradeDto) => void;
  onSettings: () => void;
}) {
  const t = useTranslations('grades');
  const fmt = useGradeFormat(data.scale);
  const { subject, grades, average } = stats;
  const tint = colorVars(subject.color);
  const trend = averageTrend([stats]);
  return (
    <div data-testid="grade-detail">
      <Link
        href={back}
        className="-ml-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[13px] text-fg-muted hover:bg-hover touch:h-9"
        data-testid="grade-back"
      >
        <ArrowLeft className="size-3.5" />
        {t('allSubjects')}
      </Link>
      <div className="mb-6 mt-2 flex items-center gap-4">
        <span
          className="flex size-16 shrink-0 items-center justify-center rounded-2xl text-[24px] font-semibold tabular-nums"
          style={{ background: tint.bg, color: tint.fg }}
          data-testid="grade-detail-average"
        >
          {fmt.average(average)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[22px] font-semibold tracking-tight">{subject.name}</h2>
          <p className="text-[13px] text-fg-muted">
            {termLabel} · {t('count', { count: grades.length })}
          </p>
        </div>
        <IconButton
          className="size-8"
          aria-label={t('subjectSettings')}
          onClick={onSettings}
          data-testid="grade-subject-settings"
        >
          <Settings2 />
        </IconButton>
        <button type="button" className={primary} onClick={onAdd} data-testid="grade-add">
          <Plus />
          <span className="hidden sm:inline">{t('newGrade')}</span>
        </button>
      </div>

      <Planner data={data} stats={stats} term={term} api={api} />

      {trend.length > 1 && (
        <section className={`${card} mt-4`}>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <h3 className={cardTitle}>{t('trend')}</h3>
            <span className="flex items-center gap-1.5 text-[12px] text-fg-muted">
              <span className="h-0.5 w-4 rounded" style={{ background: tint.fg }} />
              {t('average')}
            </span>
            <span className="flex items-center gap-1.5 text-[12px] text-fg-muted">
              <span className="size-2 rounded-full opacity-40" style={{ background: tint.fg }} />
              {t('singleGrades')}
            </span>
          </div>
          <TrendChart
            line={trend.map((p) => ({
              ...p,
              note: grades
                .filter((g) => g.day === p.day)
                .map((g) => [fmt.grade(g.value), g.note].filter(Boolean).join(' '))
                .join(', '),
            }))}
            dots={grades.flatMap((g) => (g.day ? [{ day: g.day, value: g.value }] : []))}
            target={subject.target}
            range={gradeRange(data.scale)}
            inverted={data.scale === '1-6'}
            color={tint.fg}
            format={fmt.average}
            formatDay={fmt.day}
            label={t('trendLabel', { name: subject.name })}
          />
        </section>
      )}

      <section className="mt-6">
        <h3 className={`${cardTitle} mb-1.5`}>{t('list')}</h3>
        {grades.length ? (
          <GradeList grades={[...grades].reverse()} data={data} onEdit={onEdit} />
        ) : (
          <p className="py-4 text-[14px] text-fg-muted">{t('noGradesTerm')}</p>
        )}
      </section>
    </div>
  );
}

/** Noten als Liste, neueste zuerst; ein Klick bearbeitet */
export function GradeList({
  grades,
  data,
  names,
  onEdit,
}: {
  grades: GradeDto[];
  data: GradesDto;
  /** Fach statt Art in der zweiten Zeile (Übersicht über alle Fächer) */
  names?: boolean;
  onEdit: (g: GradeDto) => void;
}) {
  const t = useTranslations('grades');
  const fmt = useGradeFormat(data.scale);
  return (
    <ul className="-mx-2">
      {grades.map((g) => {
        const subject = data.subjects.find((s) => s.id === g.subjectId)!;
        const tint = colorVars(subject.color);
        return (
          <li key={g.id}>
            <button
              type="button"
              onClick={() => onEdit(g)}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-hover"
              data-testid="grade-item"
            >
              <span
                className="flex h-9 w-11 shrink-0 items-center justify-center rounded-lg text-[15px] font-semibold tabular-nums"
                style={{ background: tint.bg, color: tint.fg }}
              >
                {fmt.grade(g.value)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px]">
                  {names ? subject.name : g.note || t(`kinds.${g.kind}`)}
                </span>
                <span className="block truncate text-[12px] text-fg-muted">
                  {[
                    ...(names || g.note ? [t(`kinds.${g.kind}`)] : []),
                    ...(names && g.note ? [g.note] : []),
                    ...(g.weight === 1 ? [] : [`×${fmt.number(g.weight)}`]),
                    ...(g.school ? [t('fromSchool')] : []),
                  ].join(' · ') || fmt.day(g.day)}
                </span>
              </span>
              <span className="shrink-0 text-[12px] tabular-nums text-fg-subtle">
                {fmt.day(g.day)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const COUNTS = ['1', '2', '3'] as const;

/** "Was brauche ich?" und "Was wäre, wenn?" für die nächsten Noten eines Fachs */
function Planner({
  data,
  stats,
  term,
  api,
}: {
  data: GradesDto;
  stats: SubjectStats;
  term: string;
  api: GradesApi;
}) {
  const t = useTranslations('grades');
  const fmt = useGradeFormat(data.scale);
  const kinds = useKindOptions();
  const { subject, grades, average } = stats;
  const [kind, setKind] = useState<GradeKind>('written');
  const [weight, setWeight] = useState(1);
  const [count, setCount] = useState<(typeof COUNTS)[number]>('1');
  const [whatIf, setWhatIf] = useState<GradeDto[]>([]);
  const { target } = subject;
  const needed =
    target === null
      ? null
      : neededFor(grades, subject.weights, data.scale, target, {
          kind,
          weight,
          count: Number(count),
        });
  const now = gradeStats(data, term);
  const then = gradeStats(data, term, whatIf);
  const result = then.subjects.find((s) => s.subject.id === subject.id)!.average;
  const [min, max] = gradeRange(data.scale);
  const targets =
    data.scale === '1-6'
      ? Array.from({ length: 31 }, (_, i) => (10 + i) / 10)
      : Array.from({ length: max - min }, (_, i) => max - i);
  if (target !== null && !targets.includes(target)) targets.push(target);

  return (
    <section className={card} data-testid="grade-planner">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <h3 className={`${cardTitle} w-full`}>{t('next')}</h3>
        <Segmented
          value={kind}
          options={kinds}
          onChange={setKind}
          label={t('kind')}
          testId="planner-kind"
        />
        <WeightPicker value={weight} onChange={setWeight} />
      </div>
      <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-8">
        <div>
          <h4 className="flex items-center gap-1.5 text-[13px] font-medium text-fg-muted">
            <Target className="size-4" />
            {t('needTitle')}
          </h4>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[14px]">
            <label className="flex items-center gap-2">
              {t('goal')}
              <Select
                value={target === null ? '' : String(target)}
                onChange={(e) =>
                  api.updateSubject.mutate({
                    id: subject.id,
                    target: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className={`${inputClass} !w-[92px]`}
                data-testid="planner-target"
              >
                <option value="">{t('noGoal')}</option>
                {targets
                  .sort((a, b) => a - b)
                  .map((v) => (
                    <option key={v} value={v}>
                      {fmt.number(v)}
                    </option>
                  ))}
              </Select>
            </label>
            <label className="flex items-center gap-2">
              {t('inNext')}
              <Select
                value={count}
                onChange={(e) => setCount(e.target.value as typeof count)}
                className={`${inputClass} !w-[64px]`}
                data-testid="planner-count"
              >
                {COUNTS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
              {t('nextGrades', { count: Number(count) })}
            </label>
          </div>
          <div className="mt-3 min-h-14 text-[14px]" data-testid="planner-result">
            {!needed ? (
              <p className="text-fg-muted">{t('needHint')}</p>
            ) : needed.kind === 'needed' ? (
              <p className="flex items-center gap-3">
                <span className="text-[32px] font-semibold leading-none tabular-nums text-[var(--c-green)]">
                  {fmt.grade(needed.value)}
                </span>
                <span className="text-fg-muted">
                  {needed.value === GRADE_STEPS[data.scale][0]!.value
                    ? t('needBest', { goal: fmt.number(target!) })
                    : t('need', { goal: fmt.number(target!), count: Number(count) })}
                </span>
              </p>
            ) : (
              <p className="font-medium">
                {t(needed.kind === 'any' ? 'needAny' : 'needImpossible', {
                  goal: fmt.number(target!),
                  count: Number(count),
                })}
              </p>
            )}
          </div>
        </div>
        <div>
          <h4 className="text-[13px] font-medium text-fg-muted">{t('whatIf')}</h4>
          <div className="mt-2.5">
            <GradePicker
              scale={data.scale}
              value={null}
              onPick={(value) =>
                setWhatIf((l) => [
                  ...l,
                  {
                    id: crypto.randomUUID?.() ?? String(Math.random()),
                    subjectId: subject.id,
                    day: null,
                    value,
                    scale: data.scale,
                    kind,
                    weight,
                    note: '',
                    school: false,
                  },
                ])
              }
              testId="whatif"
            />
          </div>
          {whatIf.length > 0 && (
            <div className="mt-3" data-testid="whatif-result">
              <div className="flex flex-wrap gap-1">
                {whatIf.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setWhatIf((l) => l.filter((x) => x.id !== g.id))}
                    aria-label={t('whatIfRemove', { grade: fmt.grade(g.value) })}
                    className="flex h-7 items-center gap-1 rounded-full border border-dashed border-[var(--c-green)] pl-2.5 pr-1.5 text-[13px] hover:bg-hover touch:h-9"
                  >
                    {fmt.grade(g.value)}
                    {g.weight !== 1 && ` ×${fmt.number(g.weight)}`}
                    <X className="size-3.5 text-fg-subtle" />
                  </button>
                ))}
              </div>
              <p className="mt-3 text-[14px]">
                {t('whatIfSubject')}{' '}
                <Change from={average} to={result} data={data} testId="whatif-average" />
                {subject.counts && (
                  <>
                    <span className="text-fg-subtle"> · </span>
                    {t('whatIfTotal')} <Change from={now.average} to={then.average} data={data} />
                  </>
                )}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Change({
  from,
  to,
  data,
  testId,
}: {
  from: number | null;
  to: number | null;
  data: GradesDto;
  testId?: string;
}) {
  const fmt = useGradeFormat(data.scale);
  const same = from === to || from === null || to === null;
  return (
    <span className="whitespace-nowrap tabular-nums" data-testid={testId}>
      {from !== null && <span className="text-fg-muted">{fmt.average(from)} → </span>}
      <span
        className="font-semibold"
        style={{
          color: same
            ? undefined
            : reaches(to, from, data.scale)
              ? 'var(--c-green)'
              : 'var(--c-red)',
        }}
      >
        {fmt.average(to)}
      </span>
    </span>
  );
}
