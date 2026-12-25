'use client';

import {
  GRADE_KINDS,
  GRADE_STEPS,
  gradeRange,
  type GradeDto,
  type GradeKind,
  type GradeScale,
  type GradeSubjectDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DateField, dayKey } from '../../ui/date-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { inputClass } from '../../ui/field';
import { Select } from '../../ui/select';
import { Segmented } from '../charts/segmented';
import { primary, useGradeFormat, type GradesApi } from './use-grades';

const WEIGHTS = [0.5, 1, 2, 3];
const caption = 'mb-1.5 block text-[12px] font-medium text-fg-muted';

/** Noten von der besten bis zur schlechtesten als Tasten */
export function GradePicker({
  scale,
  value,
  onPick,
  testId,
}: {
  scale: GradeScale;
  value: number | null;
  onPick: (v: number) => void;
  testId: string;
}) {
  const t = useTranslations('grades');
  return (
    <div className="grid grid-cols-8 gap-1" role="group" aria-label={t('grade')}>
      {GRADE_STEPS[scale].map((s) => (
        <button
          key={s.label}
          type="button"
          aria-pressed={s.value === value}
          onClick={() => onPick(s.value)}
          className={cn(
            'h-9 rounded-md text-[14px] tabular-nums transition-colors touch:h-11',
            s.value === value
              ? 'bg-[var(--c-green)] font-semibold text-white'
              : 'bg-hover hover:bg-active',
          )}
          data-testid={`${testId}-${s.label}`}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function useKindOptions() {
  const t = useTranslations('grades');
  return GRADE_KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }));
}

export function WeightPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const t = useTranslations('grades');
  const fmt = useGradeFormat('1-6');
  const list = WEIGHTS.includes(value) ? WEIGHTS : [...WEIGHTS, value];
  return (
    <Segmented
      value={String(value)}
      options={list.map((w) => ({ value: String(w), label: `×${fmt.number(w)}` }))}
      onChange={(v) => onChange(Number(v))}
      label={t('weight')}
      testId="grade-weight"
    />
  );
}

export function GradeDialog({
  api,
  scale,
  subjects,
  subjectId,
  grade,
  onClose,
}: {
  api: GradesApi;
  scale: GradeScale;
  subjects: GradeSubjectDto[];
  subjectId: string | null;
  /** Bearbeiten statt anlegen */
  grade: GradeDto | null;
  onClose: () => void;
}) {
  const t = useTranslations('grades');
  const kinds = useKindOptions();
  const [subject, setSubject] = useState(grade?.subjectId ?? subjectId ?? subjects[0]!.id);
  const [value, setValue] = useState<number | null>(grade?.value ?? null);
  const [text, setText] = useState('');
  const [day, setDay] = useState(grade ? (grade.day ?? '') : dayKey(new Date()));
  const [kind, setKind] = useState<GradeKind>(grade?.kind ?? 'written');
  const [weight, setWeight] = useState(grade?.weight ?? 1);
  const [note, setNote] = useState(grade?.note ?? '');
  const [min, max] = gradeRange(scale);
  const typed = text.trim() ? Number(text.replace(',', '.')) : null;
  const final = typed ?? value;
  const valid = final !== null && final >= min && final <= max && (day || grade?.school);
  const busy = api.createGrade.isPending || api.updateGrade.isPending;

  const save = () => {
    if (!valid || busy) return;
    const base = { kind, weight, note: note.trim(), ...(day ? { day } : {}) };
    const done = { onSuccess: onClose };
    if (!grade)
      api.createGrade.mutate({ ...base, day, value: final, scale, subjectId: subject }, done);
    else
      api.updateGrade.mutate(
        {
          ...base,
          // Unverändert: Die Note behält ihr ursprüngliches System
          ...(final !== grade.value ? { value: final, scale } : {}),
          id: grade.id,
          subjectId: subject,
        },
        done,
      );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(grade ? 'editGrade' : 'newGrade')}
        className="top-[6vh] max-h-[88dvh] overflow-y-auto"
        data-testid="grade-dialog"
      >
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {!grade && (
            <label>
              <span className={caption}>{t('subject')}</span>
              <Select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className={inputClass}
                data-testid="grade-subject"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <div>
            <span className={caption}>{t(scale === '1-6' ? 'grade' : 'points')}</span>
            <GradePicker
              scale={scale}
              value={typed ?? value}
              onPick={(v) => {
                setValue(v);
                setText('');
              }}
              testId="grade-pick"
            />
            {scale === '1-6' && (
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                inputMode="decimal"
                placeholder={t('asNumber')}
                aria-label={t('asNumber')}
                className="mt-1.5 h-8 w-full rounded-md bg-transparent px-2 text-[13px] outline-none placeholder:text-fg-subtle hover:bg-hover focus:bg-hover touch:h-10 touch:text-[16px]"
                data-testid="grade-number"
              />
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
            <div>
              <span className={caption}>{t('kind')}</span>
              <Segmented
                value={kind}
                options={kinds}
                onChange={setKind}
                label={t('kind')}
                testId="grade-kind"
              />
            </div>
            <div>
              <span className={caption}>{t('weight')}</span>
              <WeightPicker value={weight} onChange={setWeight} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className={caption}>{t('date')}</span>
              <DateField
                value={day}
                onChange={setDay}
                aria-label={t('date')}
                className={inputClass}
                data-testid="grade-day"
              />
            </div>
            <label>
              <span className={caption}>{t('note')}</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                placeholder={t('notePlaceholder')}
                className={inputClass}
                data-testid="grade-note"
              />
            </label>
          </div>
          <div className="flex items-center justify-between">
            {grade ? (
              <button
                type="button"
                className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[14px] text-[var(--c-red)] hover:bg-hover touch:h-10"
                onClick={() =>
                  api.removeGrade.mutate(
                    { subjectId: subject, id: grade.id },
                    { onSuccess: onClose },
                  )
                }
                data-testid="grade-delete"
              >
                <Trash2 className="size-4" />
                {t('delete')}
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className={primary}
              disabled={!valid || busy}
              data-testid="grade-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
