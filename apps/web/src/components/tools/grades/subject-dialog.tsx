'use client';

import {
  GRADE_KINDS,
  SUBJECT_COLORS,
  type GradeSubjectDto,
  type KindWeights,
  type SubjectColor,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { colorVars } from '../../school/use-school';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field, inputClass } from '../../ui/field';
import { Switch } from '../../ui/switch';
import { primary, type GradesApi } from './use-grades';

const EVEN: KindWeights = { written: 50, oral: 40, other: 10 };

/** Fach anlegen oder einstellen: Name, Farbe, Anteile der Arten, Wertung im Gesamtschnitt */
export function SubjectDialog({
  api,
  subject,
  used,
  onClose,
  onDeleted,
}: {
  api: GradesApi;
  subject: GradeSubjectDto | null;
  /** Schon vergebene Farben: Ein neues Fach bekommt die nächste freie */
  used: string[];
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const t = useTranslations('grades');
  const linked = Boolean(subject?.schoolRowId);
  const [name, setName] = useState(subject?.name ?? '');
  const [color, setColor] = useState(
    subject?.color ?? SUBJECT_COLORS.find((c) => !used.includes(c)) ?? 'green',
  );
  const [weights, setWeights] = useState<KindWeights | null>(subject?.weights ?? null);
  const [counts, setCounts] = useState(subject?.counts ?? true);
  const sum = weights ? weights.written + weights.oral + weights.other : 100;
  const valid = name.trim() && sum > 0;

  const save = () => {
    if (!valid) return;
    const done = { onSuccess: onClose };
    const own = linked ? {} : { name: name.trim(), color: color as SubjectColor };
    if (subject) api.updateSubject.mutate({ id: subject.id, ...own, weights, counts }, done);
    else
      api.createSubject.mutate(
        { name: name.trim(), color: color as SubjectColor, weights, counts },
        done,
      );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(subject ? 'subjectSettings' : 'newSubject')}
        className="top-[8vh] max-h-[84dvh] overflow-y-auto"
        data-testid="grade-subject-dialog"
      >
        <form
          method="post"
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {linked ? (
            <p className="text-[14px] text-fg-muted">{t('linkedHint', { name })}</p>
          ) : (
            <>
              <Field
                label={t('name')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                autoFocus={!subject}
                placeholder={t('namePlaceholder')}
                data-testid="grade-subject-name"
              />
              <fieldset>
                <legend className="mb-2 text-[12px] font-medium text-fg-muted">{t('color')}</legend>
                <div className="flex flex-wrap gap-2">
                  {[...new Set([...SUBJECT_COLORS, color])].map((c, i) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={t('colorNumber', { number: i + 1 })}
                      aria-pressed={c === color}
                      onClick={() => setColor(c)}
                      className={cn(
                        'size-7 rounded-full touch:size-9',
                        c === color &&
                          'ring-2 ring-fg ring-offset-2 ring-offset-[var(--bg-elevated)]',
                      )}
                      style={{ background: colorVars(c).fg }}
                    />
                  ))}
                </div>
              </fieldset>
            </>
          )}
          <div>
            <label className="flex items-center justify-between gap-4 text-[14px]">
              <span>
                {t('useWeights')}
                <span className="block text-[12px] text-fg-muted">{t('useWeightsHint')}</span>
              </span>
              <Switch
                checked={weights !== null}
                onCheckedChange={(on) => setWeights(on ? EVEN : null)}
                data-testid="grade-weights-toggle"
              />
            </label>
            {weights && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {GRADE_KINDS.map((k) => (
                  <label key={k} className="text-[12px] text-fg-muted">
                    {t(`kinds.${k}`)}
                    <span className="relative mt-1 block">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={weights[k]}
                        onChange={(e) =>
                          setWeights({
                            ...weights,
                            [k]: Math.min(100, Math.max(0, Math.round(Number(e.target.value)))),
                          })
                        }
                        className={cn(inputClass, 'pr-7 tabular-nums')}
                        data-testid={`grade-weights-${k}`}
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2">%</span>
                    </span>
                  </label>
                ))}
                {sum !== 100 && (
                  <p className="col-span-3 text-[12px] text-fg-muted">
                    {t(sum ? 'weightsSum' : 'weightsZero', { sum })}
                  </p>
                )}
              </div>
            )}
          </div>
          <label className="flex items-center justify-between gap-4 text-[14px]">
            {t('counts')}
            <Switch checked={counts} onCheckedChange={setCounts} data-testid="grade-counts" />
          </label>
          <div className="flex items-center justify-between">
            {subject ? (
              <button
                type="button"
                className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[14px] text-[var(--c-red)] hover:bg-hover touch:h-10"
                onClick={() => {
                  const text = t(linked ? 'removeLinked' : 'removeConfirm', { name });
                  if (!window.confirm(text)) return;
                  api.removeSubject.mutate(subject.id, {
                    onSuccess: () => {
                      onClose();
                      onDeleted?.();
                    },
                  });
                }}
                data-testid="grade-subject-delete"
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
              disabled={!valid || api.createSubject.isPending || api.updateSubject.isPending}
              data-testid="grade-subject-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
