'use client';

import {
  MAX_TRAINING_ENTRIES,
  MAX_TRAINING_SETS,
  prefillSets,
  setCounts,
  type TrainingActiveDto,
  type TrainingDto,
  type TrainingEntry,
  type TrainingFinishedDto,
  type TrainingSet,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CloudOff,
  Minus,
  MoreHorizontal,
  Play,
  Plus,
  Square,
  Timer,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiPost, errorMessage } from '@/lib/api-client';
import { chime, primeChime } from '@/lib/chime';
import { qk } from '@/lib/query-keys';
import { toolHref } from '@/lib/tools';
import { clock, countSets, nextOpen, type SetPlace } from '@/lib/training';
import { useDocumentTitle } from '@/lib/use-document-title';
import { Confetti } from '../../ui/confetti';
import { IconButton } from '../../ui/icon-button';
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from '../../ui/menu';
import { Spinner } from '../../ui/pending';
import { primaryButton } from '../library/item-dialog';
import { ExercisePicker } from './exercise-picker';
import { SetFields } from './fields';
import { newItem } from './plan-dialog';
import { useSession, useWakeLock } from './use-session';
import {
  overviewKey,
  useExercises,
  useTraining,
  useTrainingActions,
  useTrainingFormat,
  type Exercises,
} from './use-training';

const APP = { ['--app' as string]: 'var(--c-red)' };
const RESTS = [0, 30, 45, 60, 90, 120, 180];
const screen =
  'fixed inset-0 z-30 flex flex-col bg-bg pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]';

/** Trainingsmodus: eine Übung nach der anderen, alles Wichtige in Reichweite des Daumens */
export function SessionView({ ws }: { ws: string }) {
  const t = useTranslations('training');
  const router = useRouter();
  const query = useTraining(ws);
  const exercises = useExercises(query.data?.exercises);
  const [result, setResult] = useState<TrainingFinishedDto | null>(null);
  const [leaving, setLeaving] = useState(false);
  const back = toolHref(ws, 'training');
  const active = query.data?.active;
  const missing = !!query.data && !active && !result && !query.isFetching;
  useDocumentTitle(`${active?.name ?? t('kinds.strength')} | Jotion`);
  useEffect(() => {
    if (missing) router.replace(back);
  }, [missing, router, back]);

  if (result) return <Summary ws={ws} result={result} exercises={exercises} />;
  return (
    <div className={screen} style={APP} data-testid="training-session">
      {active && !leaving ? (
        <Session
          key={active.id}
          ws={ws}
          data={query.data!}
          active={active}
          exercises={exercises}
          onFinished={setResult}
          onGone={() => {
            setLeaving(true);
            router.replace(back);
          }}
        />
      ) : (
        <div className="flex flex-1 items-center justify-center text-[14px] text-fg-muted">
          {query.isError ? errorMessage(query.error) : <Spinner />}
        </div>
      )}
    </div>
  );
}

function Session({
  ws,
  data,
  active,
  exercises,
  onFinished,
  onGone,
}: {
  ws: string;
  data: TrainingDto;
  active: TrainingActiveDto;
  exercises: Exercises;
  onFinished: (r: TrainingFinishedDto) => void;
  onGone: () => void;
}) {
  const t = useTranslations('training');
  const s = useTranslations('training.session');
  const fmt = useTrainingFormat();
  const qc = useQueryClient();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { draft, patch, offline, close, reopen, forget } = useSession(ws, active, () => {
    toast.error(s('gone'));
    void qc.invalidateQueries({ queryKey: qk.training(ws) });
    onGone();
  });
  useWakeLock();
  const { entries, at, timer } = draft;
  const now = useNow();
  const entry = entries[at.entry];
  const set = entry?.sets[at.set];
  const exercise = entry && exercises.get(entry.exercise);
  const last = entry && data.last[entry.exercise];
  const { done, total } = countSets(entries);
  const open = nextOpen(entries, at.entry);
  const left = timer ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000)) : 0;

  const withSet = (place: SetPlace, p: Partial<TrainingSet>): TrainingEntry[] =>
    entries.map((e, i) =>
      i === place.entry
        ? { ...e, sets: e.sets.map((x, j) => (j === place.set ? { ...x, ...p } : x)) }
        : e,
    );
  const withEntry = (p: Partial<TrainingEntry>) =>
    entries.map((e, i) => (i === at.entry ? { ...e, ...p } : e));

  /** Hakt den Satz ab, startet die Pause und zeigt schon den nächsten */
  const check = (place: SetPlace, p: Partial<TrainingSet> = {}) => {
    const list = withSet(place, { ...p, done: true });
    const next = nextOpen(list, place.entry);
    const rest = entries[place.entry]!.rest;
    patch({
      entries: list,
      at: next ?? place,
      timer: next && rest ? { kind: 'rest', total: rest, endsAt: Date.now() + rest * 1000 } : null,
    });
  };

  // Ende von Pause oder Satz auf Zeit, auch wenn es während des Neuladens lag
  const ended = useRef(() => {});
  useEffect(() => {
    ended.current = () => {
      if (!timer) return;
      if (Date.now() - timer.endsAt < 3000) {
        chime();
        navigator.vibrate?.([120, 80, 120]);
      }
      const place = timer.place;
      if (place && entries[place.entry]?.sets[place.set]) check(place, { seconds: timer.total });
      else patch({ timer: null });
    };
  });
  const endsAt = timer?.endsAt;
  useEffect(() => {
    if (!endsAt) return;
    const id = setTimeout(() => ended.current(), Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(id);
  }, [endsAt]);

  const finish = async () => {
    if (total > done && !window.confirm(s('finishOpen', { open: total - done }))) return;
    setBusy(true);
    await close();
    try {
      const result = await apiPost<TrainingFinishedDto>(`/training/workouts/${active.id}/finish`, {
        entries,
      });
      forget();
      onFinished(result);
      void qc.invalidateQueries({ queryKey: qk.training(ws) });
    } catch (e) {
      reopen();
      setBusy(false);
      toast.error(errorMessage(e));
    }
  };
  const discard = async () => {
    if (!window.confirm(s('discardConfirm'))) return;
    setBusy(true);
    await close();
    try {
      await apiDelete(`/training/workouts/${active.id}`);
      forget();
      qc.setQueryData<TrainingDto>(overviewKey(ws), (d) => d && { ...d, active: null });
      void qc.invalidateQueries({ queryKey: qk.training(ws) });
      onGone();
    } catch (e) {
      reopen();
      setBusy(false);
      toast.error(errorMessage(e));
    }
  };
  /** Nach dem Entfernen einer Übung verschieben sich die Plätze, ein Satz auf Zeit wäre falsch */
  const removeExercise = () => {
    const list = entries.filter((_, i) => i !== at.entry);
    patch({ entries: list, at: nextOpen(list, 0) ?? { entry: 0, set: 0 }, timer: null });
  };

  const ready = !!set && !!exercise && setCounts(exercise.kind, { ...set, done: true });
  const working = timer?.kind === 'work';
  const big =
    'flex h-15 w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold disabled:opacity-50 [&_svg]:size-5';
  const main = `${big} bg-accent text-white hover:bg-accent-hover active:scale-[0.99] transition-transform`;

  return (
    <>
      <header className="flex h-13 shrink-0 items-center gap-2 px-2.5">
        <Link
          href={toolHref(ws, 'training')}
          aria-label={s('leave')}
          title={s('leave')}
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-hover"
          data-testid="training-leave"
        >
          <X className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold leading-tight">{active.name}</h1>
          <p className="text-[12px] tabular-nums text-fg-muted">
            <span aria-label={s('elapsed')}>
              {clock((now - Date.parse(active.startedAt)) / 1000)}
            </span>
            {total > 0 && (
              <span data-testid="training-progress">{` · ${t('runningSets', { done, total })}`}</span>
            )}
          </p>
        </div>
        <Menu>
          <MenuTrigger asChild>
            <IconButton
              className="size-10"
              aria-label={s('menu')}
              data-testid="training-session-menu"
            >
              <MoreHorizontal />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="end">
            {exercise && (
              <>
                <MenuItem icon={X} onSelect={removeExercise} data-testid="training-exercise-remove">
                  {t('exerciseTake', { name: exercise.name })}
                </MenuItem>
                <MenuSeparator />
              </>
            )}
            <MenuItem
              icon={Trash2}
              destructive
              onSelect={() => void discard()}
              data-testid="training-discard"
            >
              {s('discard')}
            </MenuItem>
          </MenuContent>
        </Menu>
        <button
          type="button"
          disabled={!done || busy}
          onClick={() => void finish()}
          className="h-9 shrink-0 rounded-lg px-2.5 text-[14px] font-medium hover:bg-hover disabled:opacity-40 touch:h-10"
          data-testid="training-finish"
        >
          {s('finish')}
        </button>
      </header>
      <div className="mx-3 h-1 shrink-0 overflow-hidden rounded-full bg-hover" aria-hidden>
        <div
          className="h-full rounded-full bg-[var(--app)] transition-[width] duration-300"
          style={{ width: `${total ? (done / total) * 100 : 0}%` }}
        />
      </div>
      {offline && (
        <p
          role="status"
          className="mx-3 mt-2 flex items-center gap-2 rounded-lg bg-hover px-3 py-2 text-[13px] text-fg-muted"
        >
          <CloudOff className="size-4 shrink-0" aria-hidden />
          {s('offline')}
        </p>
      )}
      <nav
        className="flex shrink-0 gap-1.5 overflow-x-auto px-3 py-3 sm:justify-center"
        aria-label={t('exercises')}
      >
        {entries.map((e, i) => (
          <Chip
            key={i}
            name={exercises.get(e.exercise).name}
            current={i === at.entry}
            done={e.sets.length > 0 && e.sets.every((x) => x.done)}
            onClick={() =>
              patch({
                at: {
                  entry: i,
                  set: Math.max(
                    0,
                    e.sets.findIndex((x) => !x.done),
                  ),
                },
              })
            }
          />
        ))}
        <button
          type="button"
          disabled={entries.length >= MAX_TRAINING_ENTRIES}
          onClick={() => setPicking(true)}
          aria-label={t('exerciseAdd')}
          title={t('exerciseAdd')}
          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-fg-muted hover:bg-hover disabled:opacity-40"
          data-testid="training-exercise-add"
        >
          <Plus className="size-4" />
        </button>
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[520px] px-4 pb-4">
          {!entry || !exercise ? (
            <div className="flex flex-col items-center gap-4 pt-[12vh] text-center">
              <p className="max-w-[280px] text-[16px] text-fg-muted">{s('empty')}</p>
              <button
                type="button"
                className={primaryButton}
                onClick={() => setPicking(true)}
                data-testid="training-exercise-first"
              >
                <Plus />
                {t('exerciseAdd')}
              </button>
            </div>
          ) : (
            <>
              <h2
                className="text-balance text-[28px] font-bold leading-tight"
                data-testid="training-current"
              >
                {exercise.name}
              </h2>
              <div className="mt-1 flex items-center gap-2 text-[13px] text-fg-muted">
                <span className="min-w-0 flex-1 truncate" data-testid="training-last">
                  {last
                    ? s('last', {
                        sets: last.sets.map((x) => fmt.set(exercise.kind, x)).join(', '),
                      })
                    : s('first')}
                </span>
                <Menu>
                  <MenuTrigger asChild>
                    <button
                      type="button"
                      className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 hover:bg-hover touch:h-9"
                      data-testid="training-rest-length"
                    >
                      <Timer className="size-3.5" aria-hidden />
                      {entry.rest ? s('restLength', { time: clock(entry.rest) }) : s('noRest')}
                    </button>
                  </MenuTrigger>
                  <MenuContent align="end">
                    {RESTS.map((rest) => (
                      <MenuCheckboxItem
                        key={rest}
                        checked={entry.rest === rest}
                        onCheckedChange={() => patch({ entries: withEntry({ rest }) })}
                      >
                        {rest ? clock(rest) : s('noRest')}
                      </MenuCheckboxItem>
                    ))}
                  </MenuContent>
                </Menu>
              </div>
              <ol className="mt-4 flex flex-col gap-1.5">
                {entry.sets.map((x, i) => (
                  <li
                    key={i}
                    className={cn(
                      'flex items-center rounded-xl border transition-colors',
                      i === at.set
                        ? 'border-[color-mix(in_srgb,var(--app)_55%,var(--border))] bg-[color-mix(in_srgb,var(--app)_8%,transparent)]'
                        : 'border-border',
                    )}
                    data-testid="training-set"
                    data-done={x.done}
                  >
                    <button
                      type="button"
                      aria-current={i === at.set}
                      onClick={() => patch({ at: { entry: at.entry, set: i } })}
                      className="flex h-12 min-w-0 flex-1 items-center gap-4 pl-4 text-left"
                    >
                      <span className="text-[13px] text-fg-muted">{s('set', { n: i + 1 })}</span>
                      <span
                        className={cn(
                          'truncate text-[17px] font-semibold tabular-nums',
                          x.done && 'text-fg-muted',
                        )}
                      >
                        {fmt.set(exercise.kind, x)}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={x.done}
                      aria-label={s('setDone', { n: i + 1 })}
                      disabled={!x.done && !setCounts(exercise.kind, { ...x, done: true })}
                      onClick={() => {
                        const place = { entry: at.entry, set: i };
                        if (x.done) patch({ entries: withSet(place, { done: false }), at: place });
                        else {
                          primeChime();
                          check(place);
                        }
                      }}
                      className="flex size-12 shrink-0 items-center justify-center disabled:opacity-40"
                      data-testid="training-set-check"
                    >
                      <span
                        className={cn(
                          'flex size-7 items-center justify-center rounded-full border-2 transition-transform active:scale-90',
                          x.done
                            ? 'border-transparent bg-[var(--app)] text-white'
                            : 'border-border',
                        )}
                      >
                        {x.done && <Check className="size-4" strokeWidth={3} />}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              <div className="mt-2 flex justify-center gap-2 text-[13px] text-fg-muted">
                <button
                  type="button"
                  disabled={entry.sets.length >= MAX_TRAINING_SETS}
                  onClick={() =>
                    patch({
                      entries: withEntry({
                        sets: [...entry.sets, { ...entry.sets.at(-1), done: false }],
                      }),
                      at: { entry: at.entry, set: entry.sets.length },
                    })
                  }
                  className="flex h-9 items-center gap-1 rounded-lg px-2.5 hover:bg-hover disabled:opacity-40 touch:h-11"
                  data-testid="training-set-add"
                >
                  <Plus className="size-4" />
                  {s('setAdd')}
                </button>
                <button
                  type="button"
                  disabled={entry.sets.length < 2 || working}
                  onClick={() => {
                    const sets = entry.sets.slice(0, -1);
                    patch({
                      entries: withEntry({ sets }),
                      at: { entry: at.entry, set: Math.min(at.set, sets.length - 1) },
                    });
                  }}
                  className="flex h-9 items-center gap-1 rounded-lg px-2.5 hover:bg-hover disabled:opacity-40 touch:h-11"
                  data-testid="training-set-remove"
                >
                  <Minus className="size-4" />
                  {s('setRemove')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {entry && set && exercise && (
        <footer className="shrink-0 border-t border-border bg-bg-elevated">
          <div className="mx-auto w-full max-w-[520px] px-4 pb-4 pt-3">
            {timer && (
              <div
                className="mb-3 rounded-2xl bg-[color-mix(in_srgb,var(--app)_11%,transparent)] px-4 py-2.5"
                role="timer"
                data-testid={working ? 'training-work' : 'training-rest'}
              >
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] text-fg-muted">
                      {working ? s('go') : s('resting')}
                    </span>
                    <span className="block text-[38px] font-bold leading-none tabular-nums">
                      {clock(left)}
                    </span>
                  </div>
                  {!working && (
                    <>
                      <button
                        type="button"
                        aria-label={s('restMore')}
                        onClick={() =>
                          patch({
                            timer: {
                              ...timer,
                              endsAt: timer.endsAt + 15_000,
                              total: timer.total + 15,
                            },
                          })
                        }
                        className="h-11 rounded-xl px-3 text-[15px] font-medium tabular-nums hover:bg-hover"
                        data-testid="training-rest-more"
                      >
                        +15
                      </button>
                      <button
                        type="button"
                        onClick={() => patch({ timer: null })}
                        className="h-11 rounded-xl border border-border bg-bg-elevated px-3.5 text-[15px] font-medium hover:bg-hover"
                        data-testid="training-rest-skip"
                      >
                        {s('restSkip')}
                      </button>
                    </>
                  )}
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-hover" aria-hidden>
                  <div
                    className="h-full rounded-full bg-[var(--app)] transition-[width] duration-500 ease-linear"
                    style={{
                      width: `${Math.min(100, Math.max(0, ((timer.endsAt - now) / 1000 / timer.total) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}
            {!working && (
              <SetFields
                key={`${at.entry}:${at.set}`}
                kind={exercise.kind}
                set={set}
                onChange={(p) => patch({ entries: withSet(at, p) })}
                className="mb-3"
              />
            )}
            {working ? (
              <button
                type="button"
                className={main}
                onClick={() => {
                  const place = timer.place!;
                  const seconds = Math.max(1, timer.total - left);
                  if (entries[place.entry]?.sets[place.set]) check(place, { seconds });
                  else patch({ timer: null });
                }}
                data-testid="training-work-stop"
              >
                <Square className="fill-current" />
                {s('timerStop')}
              </button>
            ) : !set.done ? (
              <div className="flex gap-2">
                {exercise.kind === 'time' && (
                  <button
                    type="button"
                    disabled={!ready}
                    className={cn(big, 'border border-border hover:bg-hover')}
                    onClick={() => {
                      primeChime();
                      patch({
                        timer: {
                          kind: 'work',
                          total: set.seconds!,
                          endsAt: Date.now() + set.seconds! * 1000,
                          place: at,
                        },
                      });
                    }}
                    data-testid="training-work-start"
                  >
                    <Play className="fill-current" />
                    {s('timer', { time: clock(set.seconds ?? 0) })}
                  </button>
                )}
                <button
                  type="button"
                  disabled={!ready}
                  className={main}
                  onClick={() => {
                    primeChime();
                    check(at);
                  }}
                  data-testid="training-check"
                >
                  <Check strokeWidth={3} />
                  {s('check', { n: at.set + 1 })}
                </button>
              </div>
            ) : open ? (
              <button
                type="button"
                className={main}
                onClick={() => patch({ at: open })}
                data-testid="training-next"
              >
                {s('next')}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                className={main}
                onClick={() => void finish()}
                data-testid="training-all-done"
              >
                <Trophy />
                {s('allDone')}: {s('finish')}
              </button>
            )}
          </div>
        </footer>
      )}
      {picking && (
        <ExercisePicker
          ws={ws}
          own={data.exercises}
          onClose={() => setPicking(false)}
          onPick={({ key, kind }) => {
            const item = newItem(key, kind);
            const sets = prefillSets(kind, item, data.last[key]?.sets);
            patch({
              entries: [...entries, { exercise: key, rest: item.rest, sets }],
              at: { entry: entries.length, set: 0 },
            });
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

/** Übung in der Leiste; die aktuelle rückt von selbst ins Bild */
function Chip({
  name,
  current,
  done,
  onClick,
}: {
  name: string;
  current: boolean;
  done: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [current]);
  return (
    <button
      ref={ref}
      type="button"
      aria-current={current}
      onClick={onClick}
      className={cn(
        'flex h-9 max-w-[170px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px]',
        current
          ? 'border-transparent bg-[color-mix(in_srgb,var(--app)_18%,transparent)] font-semibold'
          : 'border-border text-fg-muted hover:bg-hover',
      )}
      data-testid="training-chip"
    >
      {done && <Check className="size-3.5 shrink-0 text-[var(--app)]" strokeWidth={3} />}
      <span className="truncate">{name}</span>
    </button>
  );
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Summary({
  ws,
  result: { workout, records },
  exercises,
}: {
  ws: string;
  result: TrainingFinishedDto;
  exercises: Exercises;
}) {
  const t = useTranslations('training');
  const fmt = useTrainingFormat();
  const { savePlans } = useTrainingActions(ws);
  const tiles = [
    { key: 'duration', count: 0, value: fmt.length(workout.seconds) },
    {
      key: 'exercises',
      count: workout.entries.length,
      value: fmt.number(workout.entries.length),
    },
    { key: 'sets', count: workout.sets, value: fmt.number(workout.sets) },
    ...(workout.volume ? [{ key: 'volume', count: 0, value: fmt.kg(workout.volume) }] : []),
  ];
  return (
    <div className={cn(screen, 'overflow-y-auto')} style={APP} data-testid="training-summary">
      <Confetti count={records.length ? 90 : 40} />
      <div className="m-auto flex w-full max-w-[440px] flex-col gap-5 px-5 py-10">
        <div className="text-center">
          <span className="mx-auto flex size-20 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--app)_16%,transparent)] text-[var(--app)]">
            {records.length ? (
              <Trophy className="size-9" />
            ) : (
              <Check className="size-10" strokeWidth={3} />
            )}
          </span>
          <h1 className="mt-4 text-[30px] font-bold">{t('summary.title')}</h1>
          <p className="text-[15px] text-fg-muted">{workout.name}</p>
        </div>
        <dl className="grid grid-cols-2 gap-2.5">
          {tiles.map((x) => (
            <div
              key={x.key}
              className="flex flex-col-reverse rounded-2xl border border-border bg-bg-elevated px-4 py-3 last:odd:col-span-2"
            >
              <dt className="text-[13px] text-fg-muted">
                {t(`summary.${x.key}`, { count: x.count })}
              </dt>
              <dd className="text-[22px] font-bold tabular-nums">{x.value}</dd>
            </div>
          ))}
        </dl>
        {records.length > 0 && (
          <section className="jt-app-card p-4" data-testid="training-new-records">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <Trophy className="size-4.5 text-[var(--c-yellow)]" aria-hidden />
              {t('summary.records', { count: records.length })}
            </h2>
            <ul className="mt-2 flex flex-col gap-2.5">
              {records.map((r) => (
                <li key={`${r.exercise}:${r.metric}`} className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px]">{exercises.get(r.exercise).name}</span>
                    <span className="block text-[12px] text-fg-muted">
                      {t(`stats.metrics.${r.metric}`)}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-[17px] font-bold tabular-nums">
                      {fmt.metric(r.metric, r.value)}
                    </span>
                    <span className="block text-[12px] tabular-nums text-fg-muted">
                      {t('summary.before', { value: fmt.metric(r.metric, r.previous) })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex flex-col gap-2">
          <Link
            href={toolHref(ws, 'training')}
            className={cn(primaryButton, 'h-12 w-full rounded-xl text-[16px]')}
            data-testid="training-close"
          >
            {t('summary.close')}
          </Link>
          {!workout.planId && !savePlans.isSuccess && (
            <button
              type="button"
              disabled={savePlans.isPending}
              onClick={() =>
                savePlans.mutate({
                  plans: [
                    {
                      name: workout.name,
                      items: workout.entries.map((e) => {
                        const { kind } = exercises.get(e.exercise);
                        const first = e.sets[0]!;
                        const target =
                          kind === 'time'
                            ? first.seconds
                            : kind === 'distance'
                              ? first.meters
                              : first.reps;
                        return {
                          exercise: e.exercise,
                          sets: e.sets.length,
                          target: target ?? newItem(e.exercise, kind).target,
                          rest: e.rest,
                        };
                      }),
                    },
                  ],
                })
              }
              className="h-12 rounded-xl text-[15px] font-medium text-fg-muted hover:bg-hover disabled:opacity-50"
              data-testid="training-save-plan"
            >
              {t('summary.savePlan')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
