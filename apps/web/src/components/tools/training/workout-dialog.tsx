'use client';

import type { TrainingEntry, TrainingSet, TrainingWorkoutDetailDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { clock, parseDuration } from '@/lib/training';
import { DateField } from '../../ui/date-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Spinner } from '../../ui/pending';
import { primaryButton } from '../library/item-dialog';
import { localDay } from '../use-habits';
import { NoteField } from './activity-dialog';
import { SetFields } from './fields';
import { useTrainingFormat, useWorkout, type Exercises, type TrainingActions } from './use-training';

/** Abgeschlossenes Training ansehen und Tippfehler berichtigen: ein Satz öffnet seine Felder */
export function WorkoutDialog({
  ws,
  id,
  name,
  ...rest
}: {
  ws: string;
  id: string;
  name: string;
  exercises: Exercises;
  actions: TrainingActions;
  onClose: () => void;
}) {
  const { data } = useWorkout(ws, id, true);
  return (
    <Dialog open onOpenChange={(o) => !o && rest.onClose()}>
      <DialogContent
        title={name}
        className="top-[6vh] max-h-[88vh] overflow-y-auto"
        data-testid="training-workout-dialog"
      >
        {data ? <WorkoutForm workout={data} {...rest} /> : <Spinner />}
      </DialogContent>
    </Dialog>
  );
}

function WorkoutForm({
  workout,
  exercises,
  actions,
  onClose,
}: {
  workout: TrainingWorkoutDetailDto;
  exercises: Exercises;
  actions: TrainingActions;
  onClose: () => void;
}) {
  const t = useTranslations('training');
  const fmt = useTrainingFormat();
  const [entries, setEntries] = useState<TrainingEntry[]>(workout.entries);
  const [open, setOpen] = useState<string | null>(null);
  const [day, setDay] = useState(workout.day);
  const [time, setTime] = useState(clock(workout.seconds));
  const [note, setNote] = useState(workout.note);
  const seconds = parseDuration(time);
  const valid = !!seconds && seconds <= 86_400 && day <= localDay();
  const patch = (entry: number, set: number, p: Partial<TrainingSet>) =>
    setEntries((list) =>
      list.map((e, i) =>
        i === entry
          ? { ...e, sets: e.sets.map((s, j) => (j === set ? { ...s, ...p } : s)) }
          : e,
      ),
    );
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || actions.editWorkout.isPending) return;
        actions.editWorkout.mutate(
          { id: workout.id, entries, day, seconds: seconds!, note: note.trim() },
          { onSuccess: onClose },
        );
      }}
      className="flex flex-col gap-4"
    >
      <ul className="flex flex-col gap-3">
        {entries.map((e, i) => {
          const { name, kind } = exercises.get(e.exercise);
          const at = e.sets.findIndex((_, j) => open === `${i}:${j}`);
          return (
            <li key={i} data-testid="training-workout-entry">
              <p className="text-[15px] font-medium">{name}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {e.sets.map((s, j) => (
                  <button
                    key={j}
                    type="button"
                    aria-expanded={at === j}
                    onClick={() => setOpen(at === j ? null : `${i}:${j}`)}
                    className={cn(
                      'h-7 rounded-full border px-2.5 text-[13px] tabular-nums touch:h-9',
                      at === j
                        ? 'border-transparent bg-[color-mix(in_srgb,var(--c-red)_18%,transparent)] font-medium'
                        : 'border-border hover:bg-hover',
                    )}
                    data-testid="training-workout-set"
                  >
                    {fmt.set(kind, s)}
                  </button>
                ))}
              </div>
              {at >= 0 && (
                <SetFields
                  kind={kind}
                  set={e.sets[at]!}
                  onChange={(p) => patch(i, at, p)}
                  className="mt-2"
                />
              )}
            </li>
          );
        })}
      </ul>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label={t('duration')}
          value={time}
          onChange={(e) => setTime(e.target.value)}
          autoComplete="off"
          className="touch:h-11 touch:text-[16px]"
          data-testid="training-log-time"
        />
        <div>
          <span className="mb-1 block text-[12px] font-medium text-fg-muted">{t('day')}</span>
          <DateField
            value={day}
            onChange={setDay}
            aria-label={t('day')}
            className="w-full touch:h-11"
          />
        </div>
      </div>
      <NoteField value={note} onChange={setNote} />
      <button
        type="submit"
        disabled={!valid || actions.editWorkout.isPending}
        className={cn(primaryButton, 'ml-auto')}
        data-testid="training-workout-save"
      >
        {t('save')}
      </button>
    </form>
  );
}
