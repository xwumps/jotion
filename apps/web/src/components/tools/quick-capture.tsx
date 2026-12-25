'use client';

import {
  parseQuickTask,
  QUICK_TASK_MAX_LINES,
  QUICK_TASK_PARTS,
  splitQuickTasks,
  type LibrarySavedDto,
  type QuickCaptureDto,
  type QuickTask,
  type QuickTaskPart,
  type QuickTasksInput,
  type QuickTasksResultDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Flag, Hash, LibraryBig, Link2, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, apiPut, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { libraryHref, urlIn } from '@/lib/library';
import { isMod, useKbd } from '@/lib/keys';
import { openNewPage } from '@/lib/new-page-store';
import { qk } from '@/lib/query-keys';
import {
  closeQuickCapture,
  openQuickCapture,
  sharedDraft,
  useQuickCapture,
  type CaptureDraft,
} from '@/lib/quick-capture-store';
import { minuteOf } from '@/lib/timetable';
import { invalidateRows, timeZone } from '../database/use-database';
import { localDay } from '../database/views/dates';
import { useSchoolFormat } from '../school/use-school';
import { Dialog, DialogContent } from '../ui/dialog';
import { PendingIcon } from '../ui/pending';
import { Select } from '../ui/select';

/** So viele Zeilen zeigt die Vorschau */
const PREVIEW_LINES = 6;

/** Schnellerfassung: hängt in der Seitenleiste und öffnet sich über das Kürzel oder einen Befehl */
export function QuickCapture({ ws }: { ws: string }) {
  const draft = useQuickCapture();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const go = params.get('go');

  // App-Verknüpfung oder geteilter Inhalt (siehe /go): Fenster öffnen, Adresse aufräumen
  useEffect(() => {
    if (!go) return;
    if (go === 'new') openNewPage();
    if (go === 'capture')
      openQuickCapture(
        sharedDraft({
          title: params.get('title'),
          text: params.get('text'),
          url: params.get('url'),
        }),
      );
    router.replace(pathname);
  }, [go, params, pathname, router]);

  return draft && <CaptureDialog ws={ws} draft={draft} />;
}

function CaptureDialog({ ws, draft }: { ws: string; draft: CaptureDraft }) {
  const t = useTranslations('capture');
  const kbd = useKbd();
  const router = useRouter();
  const qc = useQueryClient();
  const input = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(draft.text ?? '');
  const [note, setNote] = useState(draft.note);
  const [ignore, setIgnore] = useState<QuickTaskPart[]>([]);

  const key = ['quick-capture', ws];
  const settings = useQuery({
    queryKey: key,
    queryFn: () => apiGet<QuickCaptureDto>(`/workspaces/${ws}/quick-capture`),
  });
  const target = useMutation({
    mutationFn: (databaseId: string) =>
      apiPut<QuickCaptureDto>(`/workspaces/${ws}/quick-capture`, { databaseId }),
    onSuccess: (s) => qc.setQueryData(key, s),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const save = useMutation({
    mutationFn: ({ again: _, ...body }: QuickTasksInput & { again: boolean }) =>
      apiPost<QuickTasksResultDto>(`/workspaces/${ws}/quick-tasks`, body),
    onError: (e) => toast.error(errorMessage(e)),
    onSuccess: ({ databaseId, rows }, { again }) => {
      const only = rows.length === 1 ? rows[0]!.id : databaseId;
      toast.success(t('saved', { count: rows.length }), {
        action: { label: t('open'), onClick: () => router.push(pageHref(ws, only)) },
      });
      invalidateRows(qc, databaseId);
      void qc.invalidateQueries({ queryKey: ['agenda', ws] });
      void qc.invalidateQueries({ queryKey: key });
      if (!again) return closeQuickCapture();
      setText('');
      setNote(undefined);
      setIgnore([]);
      input.current?.focus();
    },
  });

  // Geteilter oder eingefügter Link: statt als Aufgabe zum Lesen in die Bibliothek
  const link = urlIn(`${text}\n${note ?? ''}`);
  const toLibrary = useMutation({
    mutationFn: (url: string) =>
      apiPost<LibrarySavedDto>(`/workspaces/${ws}/library`, { kind: 'link', url }),
    onError: (e) => toast.error(errorMessage(e)),
    onSuccess: (item) => {
      toast.success(t('inLibrary'), {
        action: { label: t('open'), onClick: () => router.push(libraryHref(ws, item.id)) },
      });
      void qc.invalidateQueries({ queryKey: qk.library(ws) });
      closeQuickCapture();
    },
  });

  const now = new Date();
  const fields = settings.data?.fields;
  const missing = QUICK_TASK_PARTS.filter((p) => fields && !fields[p]);
  const context = {
    today: localDay(now),
    nowMinutes: minuteOf(now.toISOString()),
    defaultDay: draft.day,
  };
  const lines = splitQuickTasks(text);
  const tasks = lines
    .slice(0, PREVIEW_LINES)
    .map((l) => parseQuickTask(l, { ...context, ignore: [...ignore, ...missing] }));
  // Was ohne passende Spalte im Titel bleibt, wird nur erwähnt, wenn es auch vorkommt
  const all = lines.map((l) => parseQuickTask(l, context));
  const lost = missing.filter((p) => all.some((x) => has(x, p, null)));
  const tooMany = lines.length > QUICK_TASK_MAX_LINES;
  const ready = lines.length > 0 && !tooMany && !save.isPending;
  const submit = (again: boolean) => {
    if (!ready) return;
    save.mutate({
      text,
      timeZone: timeZone(),
      ...(draft.day ? { defaultDay: draft.day } : {}),
      ...(ignore.length ? { ignore } : {}),
      ...(note ? { note } : {}),
      again,
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && closeQuickCapture()}>
      <DialogContent title={t('title')} className="max-w-[560px]" data-testid="quick-capture">
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            submit(false);
          }}
        >
          <textarea
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              submit(isMod(e));
            }}
            rows={Math.min(8, Math.max(1, text.split('\n').length))}
            maxLength={20_000}
            aria-label={t('label')}
            placeholder={t('placeholder')}
            className="max-h-[40vh] w-full resize-none bg-transparent text-[17px] leading-[26px] outline-none [field-sizing:content] placeholder:text-fg-subtle"
            data-testid="capture-text"
          />

          {lines.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1.5" data-testid="capture-preview">
              {tasks.map((task, i) => (
                <li key={i} className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      'max-w-full truncate text-[13px]',
                      tasks.length > 1 ? 'text-fg' : 'text-fg-muted',
                    )}
                    data-testid="capture-title"
                  >
                    {task.title}
                  </span>
                  <Chips
                    task={task}
                    day={draft.day}
                    onIgnore={(part) => setIgnore((x) => [...x, part])}
                  />
                </li>
              ))}
              {lines.length > PREVIEW_LINES && (
                <li className="text-[12px] text-fg-subtle">
                  {t('more', { count: lines.length - PREVIEW_LINES })}
                </li>
              )}
            </ul>
          )}
          {ignore.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ignore.map((part) => (
                <button
                  key={part}
                  type="button"
                  onClick={() => setIgnore((x) => x.filter((p) => p !== part))}
                  className="h-6 rounded-full border border-dashed border-border px-2 text-[12px] text-fg-muted hover:bg-hover touch:h-8"
                  data-testid={`capture-restore-${part}`}
                >
                  {t(`restore.${part}`)}
                </button>
              ))}
            </div>
          )}
          {note && (
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-fg-muted">
              <Link2 className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate" data-testid="capture-note">
                {t('note', { text: note })}
              </span>
            </p>
          )}
          {link && (
            <button
              type="button"
              disabled={toLibrary.isPending}
              aria-busy={toLibrary.isPending}
              onClick={() => toLibrary.mutate(link)}
              className="mt-3 flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-medium hover:bg-hover disabled:opacity-60 touch:h-10"
              data-testid="capture-library"
            >
              <PendingIcon
                busy={toLibrary.isPending}
                icon={LibraryBig}
                className="size-4 text-[var(--c-yellow)]"
              />
              {t('toLibrary')}
            </button>
          )}
          {lost.length > 0 && (
            <p className="mt-2 text-[12px] text-fg-subtle" data-testid="capture-missing">
              {t('noField', { list: lost.map((p) => t(`fields.${p}`)).join(', ') })}
            </p>
          )}
          {tooMany && (
            <p className="mt-2 text-[12px] text-[var(--c-red)]" role="alert">
              {t('tooMany', { max: QUICK_TASK_MAX_LINES })}
            </p>
          )}

          <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
            <Select
              value={settings.data?.databaseId ?? ''}
              onChange={(e) => e.target.value && target.mutate(e.target.value)}
              disabled={!settings.data}
              aria-label={t('target')}
              title={t('target')}
              className="h-8 min-w-0 max-w-[240px] rounded-md bg-transparent px-2 text-[13px] text-fg-muted hover:bg-hover"
              data-testid="capture-target"
            >
              {!settings.data?.databaseId && <option value="">{t('ownList')}</option>}
              {settings.data?.databases.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title || t('untitled')}
                </option>
              ))}
            </Select>
            <span className="ml-auto hidden truncate text-[11px] text-fg-subtle sm:block touch:hidden">
              {t('hint', { newline: kbd('Shift+Enter'), again: kbd('Mod+Enter') })}
            </span>
            <button
              type="submit"
              disabled={!ready}
              className="ml-auto h-8 shrink-0 rounded-md bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 sm:ml-0 touch:h-10"
              data-testid="capture-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Kommt die Angabe im Text vor? Der vorgegebene Tag zählt nicht. */
const has = (task: QuickTask, part: QuickTaskPart, day: string | null | undefined) =>
  part === 'tags'
    ? task.tags.length > 0
    : part === 'priority'
      ? task.priority !== null
      : task.time !== null || (task.day !== null && task.day !== day);

/** Erkannte Angaben; ein Klick lässt sie stattdessen im Titel stehen */
export function Chips({
  task,
  day,
  onIgnore,
}: {
  task: QuickTask;
  day: string | undefined;
  onIgnore: (part: QuickTaskPart) => void;
}) {
  const t = useTranslations('capture');
  const fmt = useSchoolFormat();
  const chip = (part: QuickTaskPart, Icon: LucideIcon, value: string, id = part as string) => (
    <button
      key={id}
      type="button"
      // Nur aus der Vorgabe: dann steht nichts davon im Text
      disabled={!has(task, part, day)}
      onClick={() => onIgnore(part)}
      title={t('keep', { value })}
      className="inline-flex h-6 items-center gap-1 rounded-full bg-hover px-2 text-[12px] enabled:hover:bg-pressed touch:h-8"
      data-testid={`capture-${part}`}
    >
      <Icon className="size-3 opacity-70" aria-hidden />
      {value}
    </button>
  );
  return (
    <>
      {task.day &&
        chip(
          'date',
          CalendarClock,
          [
            fmt.relative(task.day, localDay(new Date())),
            [task.time, task.endTime].filter(Boolean).join(' – '),
          ]
            .filter(Boolean)
            .join(', '),
        )}
      {task.tags.map((tag) => chip('tags', Hash, tag, `tag-${tag}`))}
      {task.priority && chip('priority', Flag, t(`priority.${task.priority}`))}
    </>
  );
}
