'use client';

import {
  planStudy,
  STUDY_TOPICS_MAX,
  type SaveStudyPlanDto,
  type SaveStudyPlanInput,
  type SchoolAgendaDto,
  type SchoolAreaListItemDto,
  type StudyDay,
  type StudyPlanDto,
  type StudyTopic,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Plus, RotateCcw, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { invalidateTree } from '@/lib/hooks';
import { qk } from '@/lib/query-keys';
import { DateField, dayKey } from '../../ui/date-picker';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { ToolPage } from '../tool-page';

const MINUTES = [20, 30, 45, 60, 90, 120];
const REVIEWS = [0, 1, 2, 3];
/** Montag zuerst; 0 = Sonntag wie in planStudy */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const SIZES = [1, 2, 3] as const;

interface Prefs {
  minutes: number;
  weekdays: number[];
  reviewDays: number;
}
const PREFS_KEY = 'jotion:study-plan';
const DEFAULTS: Prefs = { minutes: 45, weekdays: [1, 2, 3, 4, 5, 6], reviewDays: 1 };
function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? 'null') as Prefs | null;
    return raw && Array.isArray(raw.weekdays) ? { ...DEFAULTS, ...raw } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

interface Entry {
  id: string;
  day: string;
  title: string;
  minutes: number;
}
interface Exam {
  id: string;
  title: string;
  day: string;
  topics: string;
}

const splitTopics = (text: string) =>
  text
    .split(/[\n;,]+/)
    .map((x) => x.replace(/^[\s\-*•\d.)]+(?=\D)/, '').trim())
    .filter(Boolean);
const toDate = (day: string) => new Date(`${day}T12:00:00`);

/** Kommende Klausuren aus allen Schulbereichen (ohne Schulbereich: keine) */
function useExams(ws: string): Exam[] {
  const { data } = useQuery({
    queryKey: ['studyExams', ws],
    queryFn: async () => {
      const areas = await apiGet<SchoolAreaListItemDto[]>(`/workspaces/${ws}/school-areas`);
      const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
      const agendas = await Promise.all(
        areas.map((a) => apiGet<SchoolAgendaDto>(`/school-areas/${a.id}/agenda?tz=${tz}`)),
      );
      return agendas.flatMap((a) =>
        a.exams.map((e): Exam => {
          const subject = a.subjects.find((s) => s.id === e.subjectId)?.title ?? '';
          const own = e.title.trim();
          const known = !subject || own.toLowerCase().includes(subject.toLowerCase());
          return {
            id: e.id,
            title: known ? own || subject : own ? `${subject}: ${own}` : subject,
            day: e.day,
            topics: e.topics,
          };
        }),
      );
    },
  });
  return data ?? [];
}

/** Lernplan: Klausur und Themen eintragen, Vorschau anpassen, als Termine übernehmen */
export function StudyView({ ws }: { ws: string }) {
  const t = useTranslations('study');
  const locale = useLocale();
  const router = useRouter();
  const qc = useQueryClient();
  const today = dayKey(new Date());
  const exams = useExams(ws);
  const plan = useQuery({
    queryKey: qk.studyPlan(ws),
    queryFn: () => apiGet<StudyPlanDto>(`/workspaces/${ws}/study-plan`),
    refetchOnMount: 'always',
  });

  const [picked, setPicked] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [exam, setExam] = useState('');
  const [topics, setTopics] = useState<StudyTopic[]>([]);
  const [draft, setDraft] = useState('');
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  // Erst im Browser, damit die Seite vom Server dieselbe ist
  useEffect(() => setPrefs(loadPrefs()), []);
  const [replace, setReplace] = useState(true);
  /** Von Hand geänderte Vorschau; null = folgt den Angaben oben */
  const [edited, setEdited] = useState<Entry[] | null>(null);

  const change = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* ohne Speicher gilt es bis zum Neuladen */
    }
  };
  const addTopics = (names: string[]) => {
    const known = new Set(topics.map((x) => x.title.toLowerCase()));
    const fresh = names.filter((n) => !known.has(n.toLowerCase()) && known.add(n.toLowerCase()));
    setTopics(
      [...topics, ...fresh.map((n) => ({ title: n.slice(0, 200), size: 2 as const }))].slice(
        0,
        STUDY_TOPICS_MAX,
      ),
    );
    setDraft('');
  };
  const pick = (e: Exam) => {
    setPicked(e.id);
    setTitle(e.title);
    setExam(e.day);
    setTopics(
      splitTopics(e.topics)
        .slice(0, STUDY_TOPICS_MAX)
        .map((x) => ({ title: x, size: 2 })),
    );
    setEdited(null);
  };

  const open = useMemo(() => plan.data?.open ?? [], [plan.data]);
  const same = (name: string) => name.toLowerCase() === title.trim().toLowerCase();
  const existing = title.trim() ? open.filter((o) => same(o.exam)).length : 0;
  // Zeit für andere Klausuren ist weg; der alte Plan derselben Klausur zählt nicht, wenn er ersetzt wird
  const others = open.filter((o) => !(replace && same(o.exam)));
  const busy: Record<string, number> = {};
  for (const o of others) busy[o.day] = (busy[o.day] ?? 0) + o.minutes;

  const entryTitle = (d: StudyDay) =>
    d.kind === 'learn'
      ? d.topics[0]!
      : d.topics.length === topics.length && topics.length > 1
        ? t('reviewAll')
        : t('review', { topics: d.topics.join(', ') });
  const suggestion: Entry[] = exam
    ? planStudy({
        from: today,
        exam,
        topics,
        minutesPerDay: prefs.minutes,
        weekdays: prefs.weekdays,
        reviewDays: prefs.reviewDays,
        busy,
      }).map((d, i) => ({ id: `${i}`, day: d.day, title: entryTitle(d), minutes: d.minutes }))
    : [];
  const entries = edited ?? suggestion;
  const edit = (id: string, patch: Partial<Entry> | null) =>
    setEdited(entries.flatMap((e) => (e.id !== id ? [e] : patch ? [{ ...e, ...patch }] : [])));
  const days = [...new Set(entries.map((e) => e.day))].sort();
  const valid = entries.filter((e) => e.title.trim() && e.minutes > 0);

  const save = useMutation({
    mutationFn: () =>
      apiPost<SaveStudyPlanDto>(`/workspaces/${ws}/study-plan`, {
        exam: title.trim(),
        entries: valid.map(({ day, title: name, minutes }) => ({
          day,
          title: name.trim(),
          minutes,
        })),
        replace: replace && existing > 0,
      } satisfies SaveStudyPlanInput),
    onSuccess: (res) => {
      invalidateTree(qc, ws);
      void qc.invalidateQueries({ queryKey: qk.studyPlan(ws) });
      void qc.invalidateQueries({ queryKey: ['agenda', ws] });
      toast.success(t('saved', { count: res.created }));
      router.push(pageHref(ws, res.databaseId));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const hint =
    !title.trim() || !exam
      ? t('needExam')
      : exam <= today
        ? t('examPast')
        : !topics.length
          ? t('needTopics')
          : !entries.length
            ? t('noDays')
            : null;

  return (
    <ToolPage
      ws={ws}
      id="study"
      actions={
        plan.data?.databaseId && (
          <Link
            href={pageHref(ws, plan.data.databaseId)}
            className="flex h-8 items-center gap-1 rounded-md px-2 text-[14px] text-fg-muted hover:bg-hover"
            data-testid="study-open"
          >
            {t('open')}
            <ArrowUpRight className="size-4" />
          </Link>
        )
      }
    >
      <Section title={t('exam')}>
        {exams.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label={t('fromSchool')}>
            {exams.map((e) => (
              <button
                key={e.id}
                type="button"
                aria-pressed={picked === e.id}
                onClick={() => pick(e)}
                className={cn(chip, picked === e.id ? chipOn : chipOff, 'max-w-full truncate')}
                data-testid="study-exam-option"
              >
                {e.title}
                <span className="ml-1.5 text-fg-subtle">
                  {toDate(e.day).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setPicked(null);
            }}
            maxLength={200}
            placeholder={t('examPlaceholder')}
            aria-label={t('exam')}
            className={cn(inputClass, 'min-w-0 flex-1 basis-[220px]')}
            data-testid="study-title"
          />
          <DateField
            value={exam}
            onChange={setExam}
            placeholder={t('examDate')}
            aria-label={t('examDate')}
            className="h-9"
            data-testid="study-date"
          />
        </div>
      </Section>

      <Section title={t('topics')}>
        <ul className="flex flex-col gap-1">
          {topics.map((x, i) => (
            <li key={i} className="flex items-center gap-2" data-testid="study-topic">
              <span className="min-w-0 flex-1 truncate text-[14px]">{x.title}</span>
              <span
                className="flex shrink-0 rounded-lg bg-hover p-0.5"
                role="group"
                aria-label={t('sizeOf', { topic: x.title })}
              >
                {SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={x.size === size}
                    onClick={() => setTopics(topics.map((y, j) => (j === i ? { ...y, size } : y)))}
                    className={cn(
                      'h-6 rounded-md px-2 text-[12px] touch:h-8',
                      x.size === size ? 'bg-bg font-medium shadow-sm' : 'text-fg-muted',
                    )}
                  >
                    {t(`size.${size}`)}
                  </button>
                ))}
              </span>
              <IconButton
                className="size-7"
                aria-label={t('removeTopic', { topic: x.title })}
                onClick={() => setTopics(topics.filter((_, j) => j !== i))}
              >
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
        {topics.length < STUDY_TOPICS_MAX && (
          <form
            method="post"
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addTopics(draft.trim() ? [draft.trim()] : []);
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => {
                // Eingefügte Liste: jede Zeile ein Thema
                const text = e.clipboardData.getData('text');
                if (!text.trim().includes('\n')) return;
                e.preventDefault();
                addTopics(splitTopics(text));
              }}
              maxLength={200}
              placeholder={t('topicPlaceholder')}
              aria-label={t('addTopic')}
              className={inputClass}
              data-testid="study-topic-input"
            />
            <IconButton
              type="submit"
              className="size-9 rounded-lg"
              aria-label={t('addTopic')}
              disabled={!draft.trim()}
            >
              <Plus />
            </IconButton>
          </form>
        )}
      </Section>

      <Section title={t('time')}>
        <Row label={t('minutesPerDay')}>
          {MINUTES.map((m) => (
            <Chip key={m} on={prefs.minutes === m} onClick={() => change({ minutes: m })}>
              {m}
            </Chip>
          ))}
        </Row>
        <Row label={t('weekdays')}>
          {WEEK.map((d) => (
            <Chip
              key={d}
              on={prefs.weekdays.includes(d)}
              onClick={() =>
                change({
                  weekdays: prefs.weekdays.includes(d)
                    ? prefs.weekdays.filter((x) => x !== d)
                    : [...prefs.weekdays, d],
                })
              }
              testId={`study-weekday-${d}`}
            >
              {/* 2027-01-03 ist ein Sonntag */}
              {toDate(`2027-01-0${3 + d}`)
                .toLocaleDateString(locale, { weekday: 'short' })
                .replace('.', '')}
            </Chip>
          ))}
        </Row>
        <Row label={t('reviewDays')}>
          {REVIEWS.map((n) => (
            <Chip key={n} on={prefs.reviewDays === n} onClick={() => change({ reviewDays: n })}>
              {n}
            </Chip>
          ))}
        </Row>
      </Section>

      <Section
        title={t('preview')}
        action={
          edited && (
            <button
              type="button"
              onClick={() => setEdited(null)}
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[13px] text-fg-muted hover:bg-hover"
              data-testid="study-reset"
            >
              <RotateCcw className="size-3.5" />
              {t('redistribute')}
            </button>
          )
        }
      >
        {hint ? (
          <p className="text-[14px] text-fg-subtle" data-testid="study-hint">
            {hint}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border" data-testid="study-preview">
              {days.map((day) => (
                <li key={day} className="flex flex-col gap-1 py-2 sm:flex-row sm:gap-3">
                  <div className="shrink-0 text-[13px] sm:w-[132px] sm:pt-1.5">
                    <span className="font-medium">
                      {toDate(day).toLocaleDateString(locale, {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    {busy[day] ? (
                      <span className="ml-2 text-fg-subtle sm:ml-0 sm:block">
                        {t('busy', { count: busy[day] })}
                      </span>
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    {entries
                      .filter((e) => e.day === day)
                      .map((e) => (
                        <div
                          key={e.id}
                          className="flex items-center gap-1"
                          data-testid="study-entry"
                        >
                          <input
                            value={e.title}
                            onChange={(ev) => edit(e.id, { title: ev.target.value })}
                            maxLength={500}
                            aria-label={t('entryTitle')}
                            className={cn(quiet, 'min-w-0 flex-1')}
                          />
                          <input
                            type="number"
                            min={5}
                            max={600}
                            step={5}
                            inputMode="numeric"
                            value={e.minutes || ''}
                            onChange={(ev) =>
                              edit(e.id, {
                                minutes: Math.min(
                                  600,
                                  Math.max(0, Math.round(Number(ev.target.value))),
                                ),
                              })
                            }
                            aria-label={t('entryMinutes')}
                            className={cn(quiet, 'w-14 text-right tabular-nums')}
                          />
                          <span className="text-[13px] text-fg-subtle">{t('min')}</span>
                          <DateField
                            value={e.day}
                            onChange={(d) => d >= today && edit(e.id, { day: d })}
                            aria-label={t('moveEntry')}
                            className="min-w-0 border-transparent px-1.5 [&>span]:hidden"
                          />
                          <IconButton
                            className="size-7"
                            aria-label={t('removeEntry')}
                            onClick={() => edit(e.id, null)}
                          >
                            <X />
                          </IconButton>
                        </div>
                      ))}
                  </div>
                </li>
              ))}
            </ul>
            {existing > 0 && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 text-[14px] text-fg-muted">
                <input
                  type="checkbox"
                  checked={replace}
                  onChange={(e) => setReplace(e.target.checked)}
                  className="size-4 accent-[var(--accent)]"
                  data-testid="study-replace"
                />
                {t('replace', { count: existing })}
              </label>
            )}
            <button
              type="button"
              disabled={!valid.length || save.isPending}
              onClick={() => save.mutate()}
              className="mt-4 h-10 w-full rounded-lg bg-accent px-5 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 sm:w-auto"
              data-testid="study-save"
            >
              {t(save.isPending ? 'saving' : 'save', { count: valid.length })}
            </button>
            <p className="mt-2 text-[13px] text-fg-subtle">{t('saveHint')}</p>
          </>
        )}
      </Section>
    </ToolPage>
  );
}

const chip = 'rounded-full border px-3 py-1 text-[13px] tabular-nums touch:py-1.5';
const chipOn = 'border-accent text-accent';
const chipOff = 'border-border text-fg-muted hover:bg-hover';
/** Feld, das erst beim Überfahren als Feld aussieht */
const quiet =
  'h-8 rounded-md bg-transparent px-2 text-[14px] outline-none hover:bg-hover focus:bg-hover touch:h-10';

function Chip({
  on,
  onClick,
  testId,
  children,
}: {
  on: boolean;
  onClick: () => void;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(chip, on ? chipOn : chipOff)}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 py-1.5 sm:flex-row sm:items-center sm:gap-3">
      <span className="shrink-0 text-[14px] text-fg-muted sm:w-[180px]">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mb-8">
      <div className="mb-2.5 flex min-h-6 items-center justify-between">
        <h2 className="text-[13px] font-medium text-fg-subtle">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
