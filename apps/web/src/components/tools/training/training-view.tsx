'use client';

import {
  ACTIVITY_KINDS,
  TRAINING_TEMPLATES,
  trainingWeeks,
  type ActivityKind,
  type TrainingDto,
  type TrainingPlanDto,
  type TrainingWorkoutDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Copy,
  Flame,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { errorMessage } from '@/lib/api-client';
import { countSets, sessionHref } from '@/lib/training';
import { Dialog, DialogContent } from '../../ui/dialog';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { Segmented } from '../charts/segmented';
import { primaryButton } from '../library/item-dialog';
import { ToolPage } from '../tool-page';
import { useToday } from '../use-habits';
import { ActivityDialog, WORKOUT_ICONS } from './activity-dialog';
import { PlanDialog } from './plan-dialog';
import { TrainingStats } from './stats';
import {
  useExercises,
  useTraining,
  useTrainingActions,
  useTrainingFormat,
  type Exercises,
  type TrainingActions,
} from './use-training';
import { WorkoutDialog } from './workout-dialog';

const APP = { ['--app' as string]: 'var(--c-red)' };
const RECENT = 6;
const heading = 'text-[15px] font-semibold';
type Tab = 'train' | 'stats';

export function TrainingView({ ws }: { ws: string }) {
  const t = useTranslations('training');
  const query = useTraining(ws);
  const actions = useTrainingActions(ws);
  const data = query.data;
  const exercises = useExercises(data?.exercises);
  const today = useToday();
  const [tab, setTab] = useState<Tab>('train');
  const [plan, setPlan] = useState<TrainingPlanDto | 'new' | null>(null);
  const [log, setLog] = useState<{ kind: ActivityKind; workout?: TrainingWorkoutDto } | null>(null);
  const [open, setOpen] = useState<TrainingWorkoutDto | null>(null);
  const [examples, setExamples] = useState(false);

  return (
    <ToolPage ws={ws} id="training" wide>
      <div className="mx-auto w-full max-w-[1000px] px-4 pb-20 pt-3 sm:px-12" style={APP}>
        {query.isError && (
          <p className="mt-6 text-[14px] text-fg-muted">{errorMessage(query.error)}</p>
        )}
        {data && (
          <>
            {data.active && <Running ws={ws} active={data.active} />}
            <Overview data={data} today={today} actions={actions} />
            <div className="my-6 max-w-[320px]">
              <Segmented
                value={tab}
                options={(['train', 'stats'] as const).map((value) => ({
                  value,
                  label: t(`tabs.${value}`),
                }))}
                onChange={setTab}
                label={t('tabs.label')}
                testId="training-tab"
              />
            </div>
            {tab === 'stats' ? (
              <TrainingStats ws={ws} data={data} today={today} exercises={exercises} />
            ) : (
              <>
                <section>
                  <div className="mb-3 flex items-center gap-2">
                    <h2 className={cn(heading, 'mr-auto')}>{t('plans')}</h2>
                    {data.plans.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExamples(true)}
                        className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-fg-muted hover:bg-hover touch:h-10"
                        data-testid="training-examples"
                      >
                        <Sparkles className="size-4" />
                        {t('examples')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPlan('new')}
                      className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium hover:bg-hover touch:h-10"
                      data-testid="training-plan-new"
                    >
                      <Plus className="size-4" />
                      {t('planNew')}
                    </button>
                  </div>
                  {data.plans.length ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {data.plans.map((p) => (
                        <PlanCard
                          key={p.id}
                          plan={p}
                          exercises={exercises}
                          actions={actions}
                          running={!!data.active}
                          onEdit={() => setPlan(p)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div data-testid="training-empty">
                      <div className="mb-5 mt-6 text-center">
                        <p className="text-[20px] font-semibold">{t('emptyTitle')}</p>
                        <p className="mx-auto mt-1 max-w-[400px] text-balance text-[14px] text-fg-muted">
                          {t('emptyText')}
                        </p>
                      </div>
                      <Examples actions={actions} exercises={exercises} />
                    </div>
                  )}
                  {!data.active && (
                    <button
                      type="button"
                      disabled={actions.start.isPending}
                      onClick={() => actions.start.mutate({ name: t('freeName') })}
                      className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-[14px] font-medium text-fg-muted hover:bg-hover"
                      data-testid="training-start-free"
                    >
                      <Play className="size-4" />
                      {t('startFree')}
                    </button>
                  )}
                </section>
                <section className="mt-8">
                  <h2 className={cn(heading, 'mb-3')}>{t('log')}</h2>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {ACTIVITY_KINDS.map((kind) => {
                      const Icon = WORKOUT_ICONS[kind];
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => setLog({ kind })}
                          className="flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-bg-elevated text-[14px] font-medium hover:bg-hover"
                          data-testid={`training-log-${kind}`}
                        >
                          <Icon className="size-4.5 text-[var(--app)]" aria-hidden />
                          {t(`kinds.${kind}`)}
                        </button>
                      );
                    })}
                  </div>
                </section>
                {data.workouts.length > 0 && (
                  <Recent
                    workouts={data.workouts}
                    actions={actions}
                    onOpen={(w) =>
                      w.kind === 'strength' ? setOpen(w) : setLog({ kind: w.kind, workout: w })
                    }
                  />
                )}
              </>
            )}
            {plan && (
              <PlanDialog
                ws={ws}
                plan={plan === 'new' ? null : plan}
                own={data.exercises}
                onClose={() => setPlan(null)}
              />
            )}
          </>
        )}
      </div>
      {examples && (
        <Dialog open onOpenChange={setExamples}>
          <DialogContent title={t('examples')} className="max-h-[80vh] overflow-y-auto">
            <Examples actions={actions} exercises={exercises} onDone={() => setExamples(false)} />
          </DialogContent>
        </Dialog>
      )}
      {log && <ActivityDialog {...log} actions={actions} onClose={() => setLog(null)} />}
      {open && (
        <WorkoutDialog
          ws={ws}
          id={open.id}
          name={open.name}
          exercises={exercises}
          actions={actions}
          onClose={() => setOpen(null)}
        />
      )}
    </ToolPage>
  );
}

function Running({ ws, active }: { ws: string; active: NonNullable<TrainingDto['active']> }) {
  const t = useTranslations('training');
  const { done, total } = countSets(active.entries);
  return (
    <Link
      href={sessionHref(ws)}
      className="jt-app-card mb-3 flex items-center gap-4 p-4"
      data-testid="training-running"
    >
      <span className="relative flex size-3 shrink-0" aria-hidden>
        <span className="absolute inset-0 animate-ping rounded-full bg-[var(--app)] opacity-60 motion-reduce:hidden" />
        <span className="size-3 rounded-full bg-[var(--app)]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold">
          {t('running')}: {active.name}
        </span>
        <span className="block text-[13px] text-fg-muted">{t('runningSets', { done, total })}</span>
      </span>
      <span className={primaryButton}>
        <Play className="fill-current" />
        <span className="max-sm:sr-only">{t('continue')}</span>
      </span>
    </Link>
  );
}

/** Wochenziel als Ring, Serie und das laufende Jahr */
function Overview({
  data,
  today,
  actions,
}: {
  data: TrainingDto;
  today: string;
  actions: TrainingActions;
}) {
  const t = useTranslations('training');
  const [editing, setEditing] = useState(false);
  const { week, streak, best } = trainingWeeks(
    data.workouts.map((w) => w.day),
    data.goal,
    today,
  );
  const year = data.workouts.filter((w) => w.day.startsWith(today.slice(0, 4)));
  const hours = year.reduce((n, w) => n + w.seconds, 0) / 3600;
  const share = Math.min(1, week / data.goal);
  const R = 30;
  const round = 2 * Math.PI * R;
  const tile =
    'flex flex-col justify-center rounded-2xl border border-border bg-bg-elevated px-3.5 py-3 sm:px-4';
  const big = 'flex items-center gap-1.5 text-[22px] font-bold tabular-nums';
  const small = 'text-[12px] leading-tight text-fg-muted';
  return (
    <div className="grid grid-cols-3 gap-2.5 md:grid-cols-[2.2fr_1fr_1fr_1fr]">
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="jt-app-card col-span-3 flex items-center gap-4 p-4 text-left md:col-span-1"
        data-testid="training-goal"
      >
        <svg viewBox="0 0 72 72" className="size-[72px] shrink-0 -rotate-90" aria-hidden>
          <circle cx="36" cy="36" r={R} fill="none" stroke="var(--active)" strokeWidth="7" />
          <circle
            cx="36"
            cy="36"
            r={R}
            fill="none"
            stroke="var(--app)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${share * round} ${round}`}
            opacity={share ? 1 : 0}
            className="transition-[stroke-dasharray] duration-700"
          />
          <text
            x="36"
            y="36"
            transform="rotate(90 36 36)"
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-current text-[19px] font-bold tabular-nums"
          >
            {week}/{data.goal}
          </text>
        </svg>
        <span className="min-w-0">
          <span className="block text-[17px] font-semibold leading-snug">
            {t('weekDays', { week })}
          </span>
          <span className="mt-1 flex items-center gap-1.5 text-[13px] font-medium text-[var(--app)]">
            <Target className="size-3.5 shrink-0" aria-hidden />
            {t('goalLeft', { left: Math.max(0, data.goal - week) })}
          </span>
        </span>
      </button>
      <div className={tile} data-testid="training-streak">
        <span className={big}>
          {streak > 0 && <Flame className="size-5 text-[var(--c-orange)]" aria-hidden />}
          {streak}
        </span>
        <span className={small}>
          {t('streak')}
          {best > streak && <span className="block">{t('bestStreak', { weeks: best })}</span>}
        </span>
      </div>
      <div className={tile}>
        <span className={big}>{year.length}</span>
        <span className={small}>{t('total')}</span>
      </div>
      <div className={tile}>
        <span className={big}>{Math.round(hours)}</span>
        <span className={small}>{t('time')}</span>
      </div>
      {editing && (
        <Dialog open onOpenChange={setEditing}>
          <DialogContent
            title={t('goalTitle')}
            description={t('goalHint')}
            className="max-w-[380px]"
          >
            <div className="flex justify-between gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={n === data.goal}
                  aria-label={t('goalDays', { count: n })}
                  onClick={() => {
                    actions.goal.mutate(n);
                    setEditing(false);
                  }}
                  className={cn(
                    'flex size-10 items-center justify-center rounded-full text-[15px] font-medium tabular-nums',
                    n === data.goal ? 'bg-accent text-white' : 'bg-hover hover:bg-pressed',
                  )}
                  data-testid={`training-goal-${n}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function PlanCard({
  plan,
  exercises,
  actions,
  running,
  onEdit,
}: {
  plan: TrainingPlanDto;
  exercises: Exercises;
  actions: TrainingActions;
  running: boolean;
  onEdit: () => void;
}) {
  const t = useTranslations('training');
  return (
    <article
      className="jt-app-card flex min-w-0 flex-col p-4"
      data-testid="training-plan"
      data-name={plan.name}
    >
      <div className="flex items-start gap-1">
        <h3 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{plan.name}</h3>
        <Menu>
          <MenuTrigger asChild>
            <IconButton
              className="-mr-1 -mt-0.5 size-7"
              aria-label={t('planMenu', { name: plan.name })}
              data-testid="training-plan-menu"
            >
              <MoreHorizontal />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem icon={Pencil} onSelect={onEdit} data-testid="training-plan-edit">
              {t('planEdit')}
            </MenuItem>
            <MenuItem
              icon={Copy}
              onSelect={() =>
                actions.savePlans.mutate({
                  plans: [
                    {
                      name: t('planCopyName', { name: plan.name.slice(0, 70) }),
                      items: plan.items,
                    },
                  ],
                })
              }
            >
              {t('planCopy')}
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              icon={Trash2}
              destructive
              onSelect={() =>
                window.confirm(t('planRemoveConfirm', { name: plan.name })) &&
                actions.removePlan.mutate(plan.id)
              }
              data-testid="training-plan-remove"
            >
              {t('planRemove')}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
      <p className="text-[13px] text-fg-muted">
        {t('planSize', {
          exercises: plan.items.length,
          sets: plan.items.reduce((n, i) => n + i.sets, 0),
        })}
      </p>
      <p className="mb-4 mt-2 line-clamp-2 text-[14px]">
        {plan.items.map((i) => exercises.get(i.exercise).name).join(', ')}
      </p>
      <button
        type="button"
        disabled={running || actions.start.isPending}
        onClick={() => actions.start.mutate({ planId: plan.id, name: plan.name })}
        className={cn(primaryButton, 'mt-auto h-10 w-full')}
        data-testid="training-start"
      >
        <Play className="fill-current" />
        {t('start')}
      </button>
    </article>
  );
}

/** Fertige Pläne; übernommen werden normale Pläne daraus, die man frei ändern kann */
function Examples({
  actions,
  exercises,
  onDone,
}: {
  actions: TrainingActions;
  exercises: Exercises;
  onDone?: () => void;
}) {
  const t = useTranslations('training');
  return (
    <div className={cn('grid gap-3', !onDone && 'md:grid-cols-3')}>
      {TRAINING_TEMPLATES.map(({ id, plans }) => (
        <article
          key={id}
          className="flex flex-col rounded-2xl border border-border bg-bg-elevated p-4"
        >
          <h3 className="text-[16px] font-semibold">{t(`templates.${id}.title`)}</h3>
          <p className="text-[13px] text-fg-muted">{t(`templates.${id}.hint`)}</p>
          <p className="mb-4 mt-2.5 text-[14px]">
            {[...new Set(plans.flatMap((p) => p.items.map((i) => i.exercise)))]
              .map((key) => exercises.get(key).name)
              .join(', ')}
          </p>
          <button
            type="button"
            disabled={actions.savePlans.isPending}
            onClick={() =>
              actions.savePlans.mutate(
                {
                  plans: plans.map((p) => ({
                    name: t(`templates.${id}.${p.id}`),
                    items: p.items,
                  })),
                },
                { onSuccess: onDone },
              )
            }
            className="mt-auto flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border text-[14px] font-medium hover:bg-hover disabled:opacity-50 touch:h-11"
            data-testid={`training-adopt-${id}`}
          >
            <Plus className="size-4" />
            {t('adopt')}
          </button>
        </article>
      ))}
    </div>
  );
}

function Recent({
  workouts,
  actions,
  onOpen,
}: {
  workouts: TrainingWorkoutDto[];
  actions: TrainingActions;
  onOpen: (w: TrainingWorkoutDto) => void;
}) {
  const t = useTranslations('training');
  const fmt = useTrainingFormat();
  const [all, setAll] = useState(false);
  return (
    <section className="mt-8">
      <h2 className={cn(heading, 'mb-1.5')}>{t('recent')}</h2>
      <ul className="-mx-2">
        {(all ? workouts : workouts.slice(0, RECENT)).map((w) => {
          const Icon = WORKOUT_ICONS[w.kind];
          return (
            <li key={w.id} className="flex items-center rounded-lg hover:bg-hover">
              <button
                type="button"
                onClick={() => onOpen(w)}
                className="flex min-h-13 min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left"
                data-testid="training-workout"
                data-name={w.name}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--app)_13%,transparent)] text-[var(--app)]">
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{w.name}</span>
                  <span className="block truncate text-[13px] text-fg-muted">
                    {[
                      fmt.length(w.seconds),
                      w.meters && fmt.distance(w.meters),
                      w.sets > 0 && t('workoutSets', { count: w.sets }),
                      w.volume > 0 && fmt.kg(w.volume),
                      w.note,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] text-fg-muted">{fmt.day(w.day)}</span>
              </button>
              <IconButton
                className="mx-1 size-8"
                aria-label={`${t('workoutRemove')}: ${w.name}`}
                onClick={() =>
                  window.confirm(t('workoutRemoveConfirm', { name: w.name })) &&
                  actions.removeWorkout.mutate(w.id)
                }
                data-testid="training-workout-remove"
              >
                <Trash2 />
              </IconButton>
            </li>
          );
        })}
      </ul>
      {!all && workouts.length > RECENT && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-1 h-9 rounded-lg px-2 text-[13px] text-fg-muted hover:bg-hover"
        >
          {t('showAll', { count: workouts.length })}
        </button>
      )}
    </section>
  );
}
