'use client';

import {
  FAMILY_REPEATS,
  isoWeekday,
  type FamilyEventDto,
  type FamilyEventInput,
  type FamilyPersonDto,
  type FamilyRepeat,
} from '@jotion/shared';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { isTouchDevice } from '@/lib/touch';
import { DateField } from '../../ui/date-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Select } from '../../ui/select';
import { Segmented } from '../charts/segmented';
import {
  caption,
  dialogClass,
  dialogFooter,
  field,
  PeoplePicker,
  primaryButton,
  RemoveButton,
  WeekdayPicker,
} from './parts';
import { useDayFormat, type FamilyActions } from './use-family';

export type EventDraft = Partial<Omit<FamilyEventDto, 'id' | 'skipped'>> & { day: string };

/** Termin anlegen oder ändern; bei einer Reihe entweder alle oder nur den angetippten Tag */
export function EventDialog({
  event,
  draft,
  day: opened,
  people,
  actions,
  onClose,
}: {
  event: FamilyEventDto | null;
  /** Vorbelegung für einen neuen Termin */
  draft?: EventDraft;
  /** Tag, an dem der Termin angetippt wurde */
  day: string;
  people: FamilyPersonDto[];
  actions: FamilyActions;
  onClose: () => void;
}) {
  const t = useTranslations('family');
  const fmt = useDayFormat();
  const from: Partial<EventDraft> = event ?? draft ?? {};
  const series = event !== null && event.repeat !== 'none';
  const [scope, setScope] = useState<'one' | 'all'>(series ? 'one' : 'all');
  const [title, setTitle] = useState(from.title ?? '');
  const [personIds, setPersonIds] = useState(from.personIds ?? []);
  const [helperId, setHelperId] = useState(from.helperId ?? null);
  // Je Reichweite ein eigenes Datum: der eine Tag oder der Anfang der Reihe
  const [oneDay, setOneDay] = useState(opened);
  const [startDay, setStartDay] = useState(from.day ?? opened);
  const [endDay, setEndDay] = useState(from.endDay ?? '');
  const [startTime, setStartTime] = useState(from.startTime ?? '');
  const [endTime, setEndTime] = useState(from.endTime ?? '');
  const [place, setPlace] = useState(from.place ?? '');
  const [note, setNote] = useState(from.note ?? '');
  const [repeat, setRepeat] = useState<FamilyRepeat>(from.repeat ?? 'none');
  const [weekdays, setWeekdays] = useState(from.weekdays ?? []);
  const [until, setUntil] = useState(from.until ?? '');

  const one = series && scope === 'one';
  const day = one ? oneDay : startDay;
  const setDay = one ? setOneDay : setStartDay;
  const kind = one ? 'none' : repeat;
  const byWeek = kind === 'weekly' || kind === 'biweekly';
  const last = kind === 'none' && !one && endDay > day ? endDay : null;
  const problem =
    startTime && endTime && !last && endTime <= startTime
      ? t('badTime')
      : kind !== 'none' && until && until < day
        ? t('badUntil')
        : null;

  const submit = () => {
    if (!title.trim() || problem || actions.busy) return;
    const body: FamilyEventInput = {
      title: title.trim(),
      personIds,
      helperId,
      day,
      endDay: last,
      startTime: startTime || null,
      endTime: (startTime && endTime) || null,
      place,
      note,
      repeat: kind,
      weekdays: byWeek ? weekdays : [],
      until: kind !== 'none' && until ? until : null,
    };
    if (one) actions.skip(event.id, opened, body, onClose);
    else actions.save('events', event?.id ?? null, body, onClose);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(event ? 'editEvent' : 'newEvent')}
        className={dialogClass}
        data-testid="family-event-dialog"
      >
        <form
          method="post"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {series && (
            <Segmented
              value={scope}
              options={[
                { value: 'one', label: t('onlyDay', { day: fmt.short(opened) }) },
                { value: 'all', label: t('wholeSeries') },
              ]}
              onChange={setScope}
              label={t('scope')}
              testId="family-scope"
            />
          )}
          <Field
            label={t('what')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            autoComplete="off"
            autoFocus={!event && !isTouchDevice()}
            placeholder={t('whatPlaceholder')}
            className="touch:h-11 touch:text-[16px]"
            data-testid="family-event-title"
          />
          <div>
            <span className={caption}>{t('who')}</span>
            <PeoplePicker
              people={people}
              value={personIds}
              onChange={setPersonIds}
              everyone={t('everyone')}
              label={t('who')}
              testId="family-event-people"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_auto_auto]">
            <div className="max-sm:col-span-2">
              <span className={caption}>{t(kind === 'none' ? 'day' : 'startsOn')}</span>
              <DateField
                value={day}
                onChange={setDay}
                aria-label={t('day')}
                className="h-9 w-full touch:h-11"
                data-testid="family-event-day"
              />
            </div>
            <label>
              <span className={caption}>{t('from')}</span>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={field}
                data-testid="family-event-start"
              />
            </label>
            <label>
              <span className={caption}>{t('to')}</span>
              <input
                type="time"
                value={endTime}
                disabled={!startTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={field}
                data-testid="family-event-end"
              />
            </label>
          </div>
          {!one && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className={caption}>{t('repeat')}</span>
                  <Select
                    value={repeat}
                    onChange={(e) => {
                      setRepeat(e.target.value as FamilyRepeat);
                      if (!weekdays.length) setWeekdays([isoWeekday(day)]);
                    }}
                    aria-label={t('repeat')}
                    className={`${field} w-full`}
                    data-testid="family-event-repeat"
                  >
                    {FAMILY_REPEATS.map((r) => (
                      <option key={r} value={r}>
                        {t(`repeatKinds.${r}`)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <span className={caption}>{t(repeat === 'none' ? 'lastDay' : 'until')}</span>
                  <div className="flex gap-1">
                    <DateField
                      value={repeat === 'none' ? endDay : until}
                      onChange={repeat === 'none' ? setEndDay : setUntil}
                      placeholder={t(repeat === 'none' ? 'sameDay' : 'forever')}
                      aria-label={t(repeat === 'none' ? 'lastDay' : 'until')}
                      className="h-9 w-full min-w-0 touch:h-11"
                      data-testid="family-event-until"
                    />
                    {(repeat === 'none' ? endDay : until) && (
                      <IconButton
                        type="button"
                        aria-label={t('clear')}
                        onClick={() => (repeat === 'none' ? setEndDay('') : setUntil(''))}
                        className="mt-0.5 shrink-0"
                      >
                        <X />
                      </IconButton>
                    )}
                  </div>
                </div>
              </div>
              {byWeek && (
                <WeekdayPicker value={weekdays} onChange={setWeekdays} label={t('weekdays')} />
              )}
            </div>
          )}
          {people.length > 1 && (
            <div>
              <span className={caption}>{t('helper')}</span>
              <PeoplePicker
                people={people}
                value={helperId ? [helperId] : []}
                onChange={(ids) => setHelperId(ids[0] ?? null)}
                everyone={t('nobody')}
                single
                label={t('helper')}
                testId="family-event-helper"
              />
            </div>
          )}
          <Field
            label={t('place')}
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            maxLength={200}
            autoComplete="off"
            className="touch:h-11 touch:text-[16px]"
            data-testid="family-event-place"
          />
          <label>
            <span className={caption}>{t('note')}</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              rows={2}
              placeholder={t('notePlaceholder')}
              className={`${field} !h-auto resize-y py-2`}
              data-testid="family-event-note"
            />
          </label>
          {problem && (
            <p role="alert" className="text-[13px] text-[var(--c-red)]">
              {problem}
            </p>
          )}
          <div className={dialogFooter}>
            {event && (
              <RemoveButton
                key={scope}
                label={t(one ? 'cancelDay' : 'delete')}
                confirm={t(one ? 'cancelDayConfirm' : series ? 'deleteSeries' : 'deleteConfirm')}
                onRemove={() =>
                  one
                    ? actions.skip(event.id, opened, undefined, onClose)
                    : actions.remove('events', event.id, onClose)
                }
                testId="family-event-remove"
              />
            )}
            <button
              type="submit"
              disabled={!title.trim() || !!problem || actions.busy}
              className={primaryButton}
              data-testid="family-event-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
