'use client';

import {
  MAX_TRAINING_ENTRIES,
  MAX_TRAINING_SETS,
  type ExerciseKind,
  type TrainingExerciseDto,
  type TrainingPlanDto,
  type TrainingPlanItem,
} from '@jotion/shared';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field, inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { primaryButton } from '../library/item-dialog';
import { ExercisePicker } from './exercise-picker';
import { NumberInput } from './fields';
import { useExercises, useTrainingActions } from './use-training';

const TARGET: Record<ExerciseKind, number> = { weight: 10, reps: 12, time: 30, distance: 1000 };
/** Vorschlag für eine neu hinzugefügte Übung */
export const newItem = (exercise: string, kind: ExerciseKind): TrainingPlanItem =>
  kind === 'distance'
    ? { exercise, sets: 1, target: TARGET.distance, rest: 0 }
    : { exercise, sets: 3, target: TARGET[kind], rest: kind === 'weight' ? 90 : 60 };

/** Plan zusammenstellen: Übungen, Sätze, Ziel je Satz und Pausen */
export function PlanDialog({
  ws,
  plan,
  own,
  onClose,
}: {
  ws: string;
  plan: TrainingPlanDto | null;
  own: TrainingExerciseDto[];
  onClose: () => void;
}) {
  const t = useTranslations('training');
  const { get } = useExercises(own);
  const { savePlans } = useTrainingActions(ws);
  const [name, setName] = useState(plan?.name ?? '');
  // Eigener Schlüssel je Zeile: Eine Übung darf mehrfach vorkommen
  const [rows, setRows] = useState(() =>
    (plan?.items ?? []).map((item, i) => ({ id: `r${i}`, item })),
  );
  const [picking, setPicking] = useState(false);
  const patch = (id: string, p: Partial<TrainingPlanItem>) =>
    setRows((list) => list.map((r) => (r.id === id ? { ...r, item: { ...r.item, ...p } } : r)));
  const move = (at: number, by: number) =>
    setRows((list) => {
      const next = [...list];
      [next[at], next[at + by]] = [next[at + by]!, next[at]!];
      return next;
    });
  const valid = name.trim() && rows.length > 0 && !savePlans.isPending;
  const small = `${inputClass} px-1 text-center tabular-nums touch:h-11 touch:text-[16px]`;
  const cell = 'mb-1 block text-center text-[11px] text-fg-muted';

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(plan ? 'planEdit' : 'planNew')}
        className="top-[6vh] flex max-h-[88vh] max-w-[560px] flex-col overflow-y-auto"
        data-testid="training-plan-dialog"
      >
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            savePlans.mutate(
              { id: plan?.id, plans: [{ name: name.trim(), items: rows.map((r) => r.item) }] },
              { onSuccess: onClose },
            );
          }}
        >
          <Field
            label={t('planName')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder={t('planNamePlaceholder')}
            className="touch:h-11 touch:text-[16px]"
            data-testid="training-plan-name"
          />
          <ul className="mt-4 flex flex-col gap-2">
            {rows.map(({ id, item }, i) => {
              const e = get(item.exercise);
              return (
                <li
                  key={id}
                  className="rounded-xl border border-border p-3 pt-2"
                  data-testid="training-plan-item"
                >
                  <div className="flex items-center gap-0.5">
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
                      {e.name}
                    </span>
                    <IconButton
                      className="size-7 disabled:opacity-30"
                      aria-label={t('up', { name: e.name })}
                      disabled={!i}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp />
                    </IconButton>
                    <IconButton
                      className="size-7 disabled:opacity-30"
                      aria-label={t('down', { name: e.name })}
                      disabled={i === rows.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown />
                    </IconButton>
                    <IconButton
                      className="size-7"
                      aria-label={t('exerciseTake', { name: e.name })}
                      onClick={() => setRows((list) => list.filter((r) => r.id !== id))}
                    >
                      <X />
                    </IconButton>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    <label>
                      <span className={cell}>{t('sets')}</span>
                      <NumberInput
                        value={item.sets}
                        min={1}
                        max={MAX_TRAINING_SETS}
                        onChange={(sets) => patch(id, { sets })}
                        className={small}
                        data-testid="training-plan-sets"
                      />
                    </label>
                    <label>
                      <span className={cell}>{t(`target.${e.kind}`)}</span>
                      <NumberInput
                        value={item.target}
                        min={1}
                        max={e.kind === 'distance' ? 1_000_000 : e.kind === 'time' ? 86_400 : 1000}
                        onChange={(target) => patch(id, { target })}
                        className={small}
                        data-testid="training-plan-target"
                      />
                    </label>
                    <label>
                      <span className={cell}>{t('rest')}</span>
                      <NumberInput
                        value={item.rest}
                        max={900}
                        onChange={(rest) => patch(id, { rest })}
                        className={small}
                        data-testid="training-plan-rest"
                      />
                    </label>
                  </div>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => setPicking(true)}
            disabled={rows.length >= MAX_TRAINING_ENTRIES}
            className="mt-2 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-[14px] font-medium text-fg-muted hover:bg-hover disabled:opacity-50"
            data-testid="training-plan-add"
          >
            <Plus className="size-4" />
            {t('exerciseAdd')}
          </button>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg px-3 text-[14px] text-fg-muted hover:bg-hover touch:h-11"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={!valid}
              className={primaryButton}
              data-testid="training-plan-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
        {picking && (
          <ExercisePicker
            ws={ws}
            own={own}
            onClose={() => setPicking(false)}
            onPick={(e) => {
              setRows((list) => [
                ...list,
                { id: `n${Math.random()}`, item: newItem(e.key, e.kind) },
              ]);
              setPicking(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
