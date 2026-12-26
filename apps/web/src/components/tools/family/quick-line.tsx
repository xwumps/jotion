'use client';

import { parseFamilyLine, type FamilyPersonDto } from '@jotion/shared';
import { ArrowRight, CalendarDays, Clock, Plus, Repeat2, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { EventDraft } from './event-dialog';
import { Faces, primaryButton, quietButton, timeText } from './parts';
import { useDayFormat, type FamilyActions } from './use-family';

/** Termin in einer Zeile: "Mia Fußball jeden Dienstag 17:00". Darunter steht, was verstanden wurde */
export function QuickLine({
  people,
  today,
  actions,
  onDetails,
  onAdded,
}: {
  people: FamilyPersonDto[];
  today: string;
  actions: FamilyActions;
  onDetails: (draft: EventDraft) => void;
  /** Tag des neuen Termins, damit die Woche dorthin springt */
  onAdded: (day: string) => void;
}) {
  const t = useTranslations('family');
  const fmt = useDayFormat();
  const [text, setText] = useState('');
  const now = new Date();
  const line = text.trim()
    ? parseFamilyLine(text, {
        today,
        nowMinutes: now.getHours() * 60 + now.getMinutes(),
        people,
      })
    : null;
  const pill = 'inline-flex h-6 items-center gap-1 rounded-md bg-hover px-2 text-[12px]';
  const example = people[0]?.name ?? 'Mia';
  return (
    <form
      method="post"
      className="mb-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!line || actions.busy) return;
        actions.save('events', null, line, () => {
          // Inzwischen Getipptes bleibt stehen
          setText((now) => (now === text ? '' : now));
          onAdded(line.day);
        });
      }}
      data-testid="family-quick"
    >
      <div className="flex items-center gap-2 rounded-xl border border-border bg-bg pl-3 pr-1.5 shadow-[var(--input-shadow)] focus-within:border-accent">
        <Plus className="size-4 shrink-0 text-fg-subtle" aria-hidden />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={200}
          placeholder={t('quickPlaceholder', { name: example })}
          aria-label={t('newEvent')}
          autoComplete="off"
          enterKeyHint="done"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-subtle touch:text-[16px]"
          data-testid="family-quick-input"
        />
        {line && (
          <button
            type="submit"
            disabled={actions.busy}
            className={primaryButton}
            data-testid="family-quick-add"
          >
            {t('add')}
          </button>
        )}
      </div>
      {line && (
        <div
          className="mt-2 flex flex-wrap items-center gap-1.5 text-fg-muted"
          data-testid="family-quick-preview"
        >
          <span className="mr-1 max-w-full truncate text-[13px] font-medium text-fg">
            {line.title}
          </span>
          <span className={pill}>
            {line.personIds.length ? (
              <>
                <Faces people={people.filter((p) => line.personIds.includes(p.id))} size={16} />
                {fmt.list(people.filter((p) => line.personIds.includes(p.id)).map((p) => p.name))}
              </>
            ) : (
              <>
                <Users className="size-3.5" />
                {t('everyone')}
              </>
            )}
          </span>
          <span className={pill}>
            <CalendarDays className="size-3.5" />
            {fmt.short(line.day)}
          </span>
          {line.startTime && (
            <span className={pill}>
              <Clock className="size-3.5" />
              {timeText(line)}
            </span>
          )}
          {line.repeat !== 'none' && (
            <span className={pill}>
              <Repeat2 className="size-3.5" />
              {t(`repeatKinds.${line.repeat}`)}
              {line.weekdays.length > 1 &&
                `: ${line.weekdays.map((d) => fmt.weekday(d, 'short')).join(', ')}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              onDetails(line);
              setText('');
            }}
            className={quietButton}
            data-testid="family-quick-details"
          >
            {t('details')}
            <ArrowRight />
          </button>
        </div>
      )}
    </form>
  );
}
