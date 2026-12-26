'use client';

import { type ActivityKind, type TrainingWorkoutDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Bike, Dumbbell, Footprints, Volleyball, Waves, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { clock, parseDuration, parseNumber } from '@/lib/training';
import { DateField } from '../../ui/date-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field, inputClass } from '../../ui/field';
import { primaryButton } from '../library/item-dialog';
import { localDay } from '../use-habits';
import type { TrainingActions } from './use-training';

export const WORKOUT_ICONS: Record<ActivityKind | 'strength', LucideIcon> = {
  strength: Dumbbell,
  run: Footprints,
  ride: Bike,
  swim: Waves,
  sport: Volleyball,
};

/** Freie Aktivität eintragen oder ändern: Dauer, auf Wunsch Strecke und Notiz */
export function ActivityDialog({
  kind,
  workout,
  actions,
  onClose,
}: {
  kind: ActivityKind;
  workout?: TrainingWorkoutDto;
  actions: TrainingActions;
  onClose: () => void;
}) {
  const t = useTranslations('training');
  const locale = useLocale();
  const [name, setName] = useState(workout?.name ?? (kind === 'sport' ? '' : t(`kinds.${kind}`)));
  const [day, setDay] = useState(workout?.day ?? localDay());
  const [time, setTime] = useState(workout ? clock(workout.seconds) : '');
  const [km, setKm] = useState(
    workout?.meters
      ? (workout.meters / 1000).toLocaleString(locale, {
          maximumFractionDigits: 3,
          useGrouping: false,
        })
      : '',
  );
  const [note, setNote] = useState(workout?.note ?? '');
  const seconds = parseDuration(time);
  const distance = parseNumber(km);
  const meters = distance ? Math.round(distance * 1000) : null;
  const valid =
    !!seconds &&
    seconds <= 86_400 &&
    (!km.trim() || (meters !== null && meters > 0 && meters <= 1_000_000)) &&
    day <= localDay();
  const busy = actions.log.isPending || actions.editWorkout.isPending;
  const input = 'touch:h-11 touch:text-[16px]';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={workout ? t('logEdit') : t(`kinds.${kind}`)} className="max-w-[400px]">
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid || busy) return;
            const values = {
              name: name.trim() || t(`kinds.${kind}`),
              day,
              seconds: seconds!,
              meters,
              note: note.trim(),
            };
            if (workout)
              actions.editWorkout.mutate({ id: workout.id, ...values }, { onSuccess: onClose });
            else actions.log.mutate({ kind, ...values }, { onSuccess: onClose });
          }}
          className="flex flex-col gap-4"
        >
          {kind === 'sport' && (
            <Field
              label={t('sportName')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('sportPlaceholder')}
              maxLength={80}
              className={input}
              autoFocus
              data-testid="training-log-name"
            />
          )}
          <Field
            label={t('duration')}
            value={time}
            onChange={(e) => setTime(e.target.value)}
            hint={t('durationHint')}
            autoComplete="off"
            className={input}
            autoFocus={kind !== 'sport'}
            data-testid="training-log-time"
          />
          <Field
            label={`${t('distance')} (${t('optional')})`}
            value={km}
            onChange={(e) => setKm(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            className={input}
            data-testid="training-log-km"
          />
          <div>
            <span className="mb-1 block text-[12px] font-medium text-fg-muted">{t('day')}</span>
            <DateField
              value={day}
              onChange={setDay}
              aria-label={t('day')}
              className="w-full touch:h-11"
              data-testid="training-log-day"
            />
          </div>
          <NoteField value={note} onChange={setNote} />
          <button
            type="submit"
            disabled={!valid || busy}
            className={cn(primaryButton, 'ml-auto')}
            data-testid="training-log-save"
          >
            {t('save')}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('training');
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-fg-muted">{t('note')}</span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={1000}
        rows={2}
        className={cn(inputClass, 'h-auto resize-none py-2 touch:text-[16px]')}
        data-testid="training-note"
      />
    </label>
  );
}
