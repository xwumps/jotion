'use client';

import type { ExerciseKind, TrainingDto, TrainingMetric, TrainingPointDto } from '@jotion/shared';
import { Trophy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { inputClass } from '../../ui/field';
import { Select } from '../../ui/select';
import { Bars } from '../charts/bars';
import { Segmented } from '../charts/segmented';
import { TrendChart } from '../charts/trend-chart';
import { YearTiles } from '../charts/year-tiles';
import { useExerciseHistory, useTrainingFormat, type Exercises } from './use-training';

const COLOR = 'var(--c-red)';
const card = 'rounded-2xl border border-border bg-bg-elevated p-4 sm:p-5';
const heading = 'text-[14px] font-semibold';
const METRICS: Record<ExerciseKind, TrainingMetric[]> = {
  weight: ['weight', 'e1rm', 'volume'],
  reps: ['reps'],
  time: ['seconds'],
  distance: ['meters', 'pace'],
};
/** Die Achse zeigt ganze Zahlen: Strecke in Kilometern, Tempo und lange Zeiten in Minuten */
const axis = (metric: TrainingMetric, max: number) =>
  metric === 'meters' ? 1000 : metric === 'pace' || (metric === 'seconds' && max > 180) ? 60 : 1;

/** Auswertung: Trainingstage, Verlauf je Übung und Rekorde */
export function TrainingStats({
  ws,
  data,
  today,
  exercises,
}: {
  ws: string;
  data: TrainingDto;
  today: string;
  exercises: Exercises;
}) {
  const t = useTranslations('training');
  const fmt = useTrainingFormat();
  const days = useMemo(() => {
    const map = new Map<string, { seconds: number; names: string[] }>();
    for (const w of data.workouts) {
      const d = map.get(w.day) ?? { seconds: 0, names: [] };
      map.set(w.day, { seconds: d.seconds + w.seconds, names: [w.name, ...d.names] });
    }
    return map;
  }, [data.workouts]);
  const byExercise = useMemo(() => {
    const map = new Map<string, TrainingDto['records']>();
    for (const r of data.records) map.set(r.exercise, [...(map.get(r.exercise) ?? []), r]);
    return [...map].map(([key, records]) => ({ ...exercises.get(key), records }));
  }, [data.records, exercises]);

  if (!data.workouts.length)
    return (
      <p className="mx-auto max-w-[360px] py-20 text-balance text-center text-[15px] text-fg-muted">
        {t('stats.empty')}
      </p>
    );
  return (
    <div className="flex flex-col gap-4">
      <section className={card}>
        <h2 className={`${heading} mb-3`}>{t('stats.calendar')}</h2>
        <YearTiles
          today={today}
          color={COLOR}
          value={(day) => days.get(day)?.seconds ?? 0}
          describe={(day) => {
            const d = days.get(day);
            return d ? `${d.names.join(', ')} (${fmt.length(d.seconds)})` : t('stats.none');
          }}
          less={t('stats.less')}
          more={t('stats.more')}
          testId="training"
        />
      </section>
      {Object.keys(data.last).length > 0 && (
        <Course ws={ws} data={data} exercises={exercises} />
      )}
      {byExercise.length > 0 && (
        <section className={card}>
          <h2 className={heading}>{t('stats.records')}</h2>
          <ul className="mt-2 divide-y divide-border">
            {byExercise.map((e) => (
              <li
                key={e.key}
                className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-2.5"
                data-testid="training-record"
                data-exercise={e.key}
              >
                <span className="flex min-w-[180px] flex-1 items-center gap-2 text-[15px]">
                  <Trophy className="size-4 shrink-0 text-[var(--c-yellow)]" aria-hidden />
                  {e.name}
                </span>
                {e.records.map((r) => (
                  <span key={r.metric} className="text-right" title={fmt.day(r.day)}>
                    <span className="block text-[15px] font-semibold tabular-nums">
                      {fmt.metric(r.metric, r.value)}
                    </span>
                    <span className="block text-[11px] text-fg-muted">
                      {t(`stats.metrics.${r.metric}`)}
                    </span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Verlauf einer Übung; zuerst die zuletzt trainierte */
function Course({
  ws,
  data,
  exercises,
}: {
  ws: string;
  data: TrainingDto;
  exercises: Exercises;
}) {
  const t = useTranslations('training');
  const known = useMemo(
    () =>
      Object.entries(data.last)
        .sort(([, a], [, b]) => b.day.localeCompare(a.day))
        .map(([key]) => exercises.get(key)),
    [data.last, exercises],
  );
  const [picked, setPicked] = useState<string | null>(null);
  const [wanted, setWanted] = useState<TrainingMetric>('weight');
  const exercise = known.find((e) => e.key === picked) ?? known[0]!;
  const metrics = METRICS[exercise.kind];
  const metric = metrics.includes(wanted) ? wanted : metrics[0]!;
  const points = useExerciseHistory(ws, exercise.key).data;
  return (
    <section className={card} data-testid="training-course">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className={`${heading} mr-auto`}>{t('stats.course')}</h2>
        <Select
          value={exercise.key}
          onChange={(e) => setPicked(e.target.value)}
          aria-label={t('stats.exercise')}
          className={`${inputClass} w-full sm:w-[220px] touch:h-10`}
          data-testid="training-course-exercise"
        >
          {known.map((e) => (
            <option key={e.key} value={e.key}>
              {e.name}
            </option>
          ))}
        </Select>
        {metrics.length > 1 && (
          <Segmented
            value={metric}
            options={metrics.map((m) => ({ value: m, label: t(`stats.metrics.${m}`) }))}
            onChange={setWanted}
            label={t('stats.metric')}
            testId="training-metric"
          />
        )}
      </div>
      <div className="min-h-[180px]">
        {points && <Chart points={points} metric={metric} name={exercise.name} />}
      </div>
      {metric === 'e1rm' && (
        <p className="mt-3 text-[12px] text-fg-subtle">{t('stats.e1rmHint')}</p>
      )}
    </section>
  );
}

function Chart({
  points,
  metric,
  name,
}: {
  points: TrainingPointDto[];
  metric: TrainingMetric;
  name: string;
}) {
  const t = useTranslations('training');
  const fmt = useTrainingFormat();
  const label = t('stats.chartLabel', { metric: t(`stats.metrics.${metric}`), exercise: name });
  const line = points.flatMap((p) =>
    p.values[metric] === undefined ? [] : [{ day: p.day, value: p.values[metric] }],
  );
  if (line.length < 2)
    return (
      <p className="flex h-[180px] flex-col items-center justify-center gap-1 text-center text-[14px] text-fg-muted">
        {line[0] && (
          <span className="text-[26px] font-bold tabular-nums text-fg">
            {fmt.metric(metric, line[0].value)}
          </span>
        )}
        {t('stats.onlyOne')}
      </p>
    );
  if (metric === 'volume') {
    const shown = line.slice(-16);
    return (
      <Bars
        bars={shown.map((p, i) => ({
          key: p.day,
          label: i === 0 || i === shown.length - 1 ? fmt.day(p.day) : '',
          value: p.value,
          title: `${fmt.day(p.day)}: ${fmt.metric(metric, p.value)}`,
        }))}
        color={COLOR}
        height={150}
        label={label}
      />
    );
  }
  const unit = axis(metric, Math.max(...line.map((p) => p.value)));
  return (
    <TrendChart
      line={line.map((p) => ({ ...p, value: p.value / unit }))}
      range={[0, Infinity]}
      inverted={metric === 'pace'}
      color={COLOR}
      format={(v) => fmt.metric(metric, v * unit)}
      formatDay={fmt.day}
      label={label}
    />
  );
}
