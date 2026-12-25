'use client';

import type { DateValue, PlannerItemDto } from '@jotion/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { atMinute, minuteFromClock, moveToDay } from '@/lib/planner';
import { minuteOf } from '@/lib/timetable';
import { clock } from '../../school/use-school';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field } from '../../ui/field';

/** Datum und Uhrzeit eines Eintrags genau festlegen (Felder des Systems, auf dem Handy als Rad) */
export function DateDialog({
  item,
  onClose,
  onSave,
}: {
  item: PlannerItemDto;
  onClose: () => void;
  onSave: (date: DateValue) => void;
}) {
  const t = useTranslations('today');
  const { date } = item;
  // Mehrtägige Einträge behalten ihre Länge und Uhrzeit
  const long = item.endDay !== item.day;
  const [day, setDay] = useState(item.day);
  const [from, setFrom] = useState(date.hasTime ? clock(minuteOf(date.start)) : '');
  const [to, setTo] = useState(date.hasTime && date.end ? clock(minuteOf(date.end)) : '');
  const start = minuteFromClock(from);
  const end = minuteFromClock(to);
  const valid = Boolean(day) && (start === null || end === null || end > start);
  const save = () => {
    if (!valid) return;
    if (item.kind === 'todo' || long) return onSave(moveToDay(date, item.day, day));
    onSave({
      start: start === null ? day : atMinute(day, start),
      end: start === null || end === null ? null : atMinute(day, end),
      hasTime: start !== null,
      timeZone: date.timeZone,
    });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={item.title || t('untitled')} className="max-w-[360px]">
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="flex flex-col gap-3"
          data-testid="today-date-dialog"
        >
          <Field
            label={t('date')}
            type="date"
            required
            value={day}
            onChange={(e) => setDay(e.target.value)}
            data-testid="today-date"
          />
          {item.kind === 'row' && !long && (
            <div className="grid grid-cols-2 gap-3">
              <Field
                label={t('from')}
                type="time"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                data-testid="today-from"
              />
              <Field
                label={t('to')}
                type="time"
                value={to}
                disabled={start === null}
                onChange={(e) => setTo(e.target.value)}
                data-testid="today-to"
              />
            </div>
          )}
          <button
            type="submit"
            disabled={!valid}
            className="mt-1 h-9 rounded-lg bg-accent text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            data-testid="today-date-save"
          >
            {t('save')}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
