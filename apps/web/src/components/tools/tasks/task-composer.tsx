'use client';

import {
  parseQuickTask,
  QUICK_TASK_PARTS,
  type QuickCaptureDto,
  type QuickTaskPart,
  type QuickTasksResultDto,
} from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CornerDownLeft, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type RefObject } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { minuteOf } from '@/lib/timetable';
import { invalidateRows, timeZone } from '../../database/use-database';
import { localDay } from '../../database/views/dates';
import { Chips } from '../quick-capture';

/** Eine Zeile zum schnellen Anlegen, versteht dasselbe wie die Schnellerfassung */
export function TaskComposer({
  ws,
  day,
  inputRef,
}: {
  ws: string;
  /** Tag ohne eigene Angabe */
  day: string | undefined;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const t = useTranslations('tasksTool');
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [ignore, setIgnore] = useState<QuickTaskPart[]>([]);
  const settings = useQuery({
    queryKey: ['quick-capture', ws],
    queryFn: () => apiGet<QuickCaptureDto>(`/workspaces/${ws}/quick-capture`),
  }).data;
  const add = useMutation({
    mutationFn: (line: string) =>
      apiPost<QuickTasksResultDto>(`/workspaces/${ws}/quick-tasks`, {
        text: line,
        timeZone: timeZone(),
        ...(day ? { defaultDay: day } : {}),
        ...(ignore.length ? { ignore } : {}),
      }),
    onMutate: () => {
      setText('');
      setIgnore([]);
    },
    onSuccess: ({ databaseId }) => {
      invalidateRows(qc, databaseId);
      void qc.invalidateQueries({ queryKey: ['agenda', ws] });
      void qc.invalidateQueries({ queryKey: ['quick-capture', ws] });
    },
    onError: (e, line) => {
      toast.error(errorMessage(e));
      setText((now) => now || line);
    },
  });
  const now = new Date();
  const missing = QUICK_TASK_PARTS.filter((p) => settings && !settings.fields[p]);
  const task = text.trim()
    ? parseQuickTask(text.trim(), {
        today: localDay(now),
        nowMinutes: minuteOf(now.toISOString()),
        defaultDay: day,
        ignore: [...ignore, ...missing],
      })
    : null;
  const target = settings?.databases.find((d) => d.id === settings.databaseId)?.title;
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) add.mutate(text.trim());
      }}
      className="rounded-xl border border-border bg-bg shadow-[var(--input-shadow)] transition-[border-color,box-shadow] focus-within:border-accent focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_14%,transparent)]"
    >
      <div className="flex h-11 items-center gap-2.5 pl-3 pr-1.5">
        <Plus className="size-[18px] shrink-0 text-accent" aria-hidden />
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.currentTarget.blur();
          }}
          placeholder={t('addPlaceholder')}
          aria-label={t('add')}
          maxLength={2000}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-subtle touch:text-[16px]"
          data-testid="tasks-add"
        />
        {task && (
          <button
            type="submit"
            aria-label={t('add')}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white hover:bg-accent-hover"
            data-testid="tasks-add-save"
          >
            <CornerDownLeft className="size-4" />
          </button>
        )}
      </div>
      {task && (
        <div
          className="flex flex-wrap items-center gap-1.5 border-t border-border px-3 py-2 text-[12px] text-fg-subtle"
          data-testid="tasks-add-preview"
        >
          <Chips task={task} day={day} onIgnore={(p) => setIgnore((x) => [...x, p])} />
          <span className="ml-auto truncate">{t('addTo', { title: target || t('ownList') })}</span>
        </div>
      )}
    </form>
  );
}
