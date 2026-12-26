'use client';

import {
  EXERCISE_KINDS,
  MUSCLES,
  type ExerciseKind,
  type Muscle,
  type TrainingExerciseDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { isTouchDevice } from '@/lib/touch';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field, inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Select } from '../../ui/select';
import { primaryButton } from '../library/item-dialog';
import { useExercises, useTrainingActions, type Exercise } from './use-training';

/** Übung aussuchen: suchen, nach Muskelgruppe filtern oder eine eigene anlegen */
export function ExercisePicker({
  ws,
  own,
  onPick,
  onClose,
}: {
  ws: string;
  own: TrainingExerciseDto[];
  onPick: (e: Exercise) => void;
  onClose: () => void;
}) {
  const t = useTranslations('training');
  const { all } = useExercises(own);
  const { removeExercise } = useTrainingActions(ws);
  const [text, setText] = useState('');
  const [muscle, setMuscle] = useState<Muscle | 'all'>('all');
  const [form, setForm] = useState<Exercise | 'new' | null>(null);
  const needle = text.trim().toLocaleLowerCase();
  const shown = all.filter(
    (e) =>
      (muscle === 'all' || e.muscle === muscle) && e.name.toLocaleLowerCase().includes(needle),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && (form ? setForm(null) : onClose())}>
      <DialogContent
        title={t(form ? (form === 'new' ? 'exerciseOwnNew' : 'exerciseOwnEdit') : 'exercisePick')}
        className="top-[8vh]"
        data-testid="training-picker"
      >
        {form ? (
          <ExerciseForm
            ws={ws}
            exercise={form === 'new' ? null : form}
            name={text.trim()}
            muscle={muscle === 'all' ? 'full' : muscle}
            onBack={() => setForm(null)}
            onCreated={onPick}
          />
        ) : (
          <>
            <label className="flex h-10 items-center gap-2 rounded-lg border border-border px-2.5 focus-within:border-accent touch:h-11">
              <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
              <input
                type="search"
                value={text}
                autoFocus={!isTouchDevice()}
                onChange={(e) => setText(e.target.value)}
                placeholder={t('exerciseSearch')}
                aria-label={t('exerciseSearch')}
                className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg-subtle touch:text-[16px]"
                data-testid="training-search"
              />
            </label>
            <div className="-mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5 pb-1">
              {(['all', ...MUSCLES] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={muscle === m}
                  onClick={() => setMuscle(m)}
                  className={cn(
                    'h-7 shrink-0 rounded-full border px-3 text-[13px] transition-colors touch:h-9',
                    muscle === m
                      ? 'border-transparent bg-[color-mix(in_srgb,var(--c-red)_18%,transparent)] font-medium'
                      : 'border-border text-fg-muted hover:bg-hover',
                  )}
                >
                  {t(`muscles.${m}`)}
                </button>
              ))}
            </div>
            <ul className="-mx-2 mt-2 h-[46vh] overflow-y-auto">
              {shown.map((e) => (
                <li key={e.key} className="flex items-center rounded-lg hover:bg-hover">
                  <button
                    type="button"
                    onClick={() => onPick(e)}
                    className="flex min-h-11 min-w-0 flex-1 items-baseline gap-2 px-2 py-2.5 text-left text-[15px]"
                    data-testid={`training-pick-${e.own ? 'own' : e.key}`}
                  >
                    <span className="truncate">{e.name}</span>
                    <span className="shrink-0 text-[12px] text-fg-subtle">
                      {t(`muscles.${e.muscle}`)}
                    </span>
                  </button>
                  {e.own && (
                    <>
                      <IconButton
                        className="size-8"
                        aria-label={`${t('exerciseOwnEdit')}: ${e.name}`}
                        onClick={() => setForm(e)}
                      >
                        <Pencil />
                      </IconButton>
                      <IconButton
                        className="mr-1 size-8"
                        aria-label={t('exerciseRemove', { name: e.name })}
                        onClick={() =>
                          window.confirm(t('exerciseRemoveConfirm', { name: e.name })) &&
                          removeExercise.mutate(e.key)
                        }
                      >
                        <Trash2 />
                      </IconButton>
                    </>
                  )}
                </li>
              ))}
              {!shown.length && (
                <li className="px-2 py-8 text-center text-[14px] text-fg-muted">
                  {t('exerciseNone')}
                </li>
              )}
            </ul>
            <button
              type="button"
              onClick={() => setForm('new')}
              className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-border text-[14px] font-medium hover:bg-hover touch:h-11"
              data-testid="training-own-new"
            >
              <Plus className="size-4" />
              {t('exerciseOwnNew')}
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExerciseForm({
  ws,
  exercise,
  onBack,
  onCreated,
  ...start
}: {
  ws: string;
  exercise: Exercise | null;
  name: string;
  muscle: Muscle;
  onBack: () => void;
  onCreated: (e: Exercise) => void;
}) {
  const t = useTranslations('training');
  const { addExercise, editExercise } = useTrainingActions(ws);
  const [name, setName] = useState(exercise?.name ?? start.name);
  const [muscle, setMuscle] = useState<Muscle>(exercise?.muscle ?? start.muscle);
  const [kind, setKind] = useState<ExerciseKind>(exercise?.kind ?? 'weight');
  const busy = addExercise.isPending || editExercise.isPending;
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || busy) return;
        const values = { name: name.trim(), muscle };
        if (exercise) editExercise.mutate({ id: exercise.key, ...values }, { onSuccess: onBack });
        else
          addExercise.mutate(
            { ...values, kind },
            { onSuccess: ({ id }) => onCreated({ key: id, ...values, kind, own: true }) },
          );
      }}
      className="flex flex-col gap-4"
    >
      <Field
        label={t('exerciseName')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
        autoFocus
        className="touch:h-11 touch:text-[16px]"
        data-testid="training-own-name"
      />
      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-fg-muted">{t('muscle')}</span>
        <Select
          value={muscle}
          onChange={(e) => setMuscle(e.target.value as Muscle)}
          className={cn(inputClass, 'touch:h-11')}
          data-testid="training-own-muscle"
        >
          {MUSCLES.map((m) => (
            <option key={m} value={m}>
              {t(`muscles.${m}`)}
            </option>
          ))}
        </Select>
      </label>
      {!exercise && (
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-fg-muted">{t('kind')}</span>
          <Select
            value={kind}
            onChange={(e) => setKind(e.target.value as ExerciseKind)}
            className={cn(inputClass, 'touch:h-11')}
            data-testid="training-own-kind"
          >
            {EXERCISE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`exerciseKinds.${k}`)}
              </option>
            ))}
          </Select>
        </label>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onBack}
          className="h-9 rounded-lg px-3 text-[14px] text-fg-muted hover:bg-hover touch:h-11"
        >
          {t('back')}
        </button>
        <button
          type="submit"
          disabled={!name.trim() || busy}
          className={primaryButton}
          data-testid="training-own-save"
        >
          {t('save')}
        </button>
      </div>
    </form>
  );
}
