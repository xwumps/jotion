'use client';

import type { LessonState, SchoolSubjectDto, TimetableDto } from '@jotion/shared';
import { SUBJECT_COLORS } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  BookOpen,
  ClipboardCheck,
  Clock,
  Info,
  MapPin,
  Maximize2,
  Palette,
  User,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { pageHref } from '@/lib/format';
import type { LessonBlock } from '@/lib/timetable';
import { inputClass } from '../ui/field';
import {
  clock,
  colorVars,
  isBreakBlock,
  useCreateFromLesson,
  useSchoolFormat,
  useSubjectColor,
} from './use-school';

const STATE_COLOR: Record<LessonState, string> = {
  normal: 'gray',
  note: 'gray',
  cancelled: 'red',
  substitution: 'orange',
  roomChange: 'blue',
  additional: 'green',
  exam: 'red',
};

/** Kleines Schild: Entfall, Vertretung, neuer Raum, Klausur … */
export function StateBadge({ state, className }: { state: LessonState; className?: string }) {
  const t = useTranslations('school');
  if (state === 'normal') return null;
  const c = STATE_COLOR[state];
  return (
    <span
      className={cn(
        'w-fit max-w-full shrink-0 truncate rounded px-1 text-[11px] font-semibold leading-[16px]',
        state === 'exam' && 'text-white',
        className,
      )}
      style={
        state === 'exam'
          ? { background: 'var(--c-red)' }
          : {
              color: `var(--c-${c})`,
              background: 'var(--bg)',
              boxShadow: `inset 0 0 0 1px color-mix(in srgb, var(--c-${c}) 45%, transparent)`,
            }
      }
      data-testid="lesson-state"
    >
      {t(`state.${state}`)}
    </span>
  );
}

function Fact({ icon: Icon, children }: { icon: typeof Clock; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[13px]">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-fg-subtle" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

const Was = ({ value }: { value: string }) =>
  value ? <s className="ml-1.5 text-fg-subtle">{value}</s> : null;

/** Eine Stunde im Stundenplan angetippt: alles dazu und Hausaufgabe oder Klausur eintragen */
export function LessonDetails({
  ws,
  data,
  block,
  subject,
  onClose,
}: {
  ws: string;
  data: TimetableDto;
  block: LessonBlock;
  subject: SchoolSubjectDto | undefined;
  onClose: () => void;
}) {
  const t = useTranslations('school');
  const fmt = useSchoolFormat();
  const router = useRouter();
  const first = block.lessons[0]!;
  const [title, setTitle] = useState('');
  const [colors, setColors] = useState(false);
  const create = useCreateFromLesson(data.areaId, (row, { kind }) => {
    if (kind === 'homework') {
      toast.success(t('homeworkCreated'), {
        action: { label: t('open'), onClick: () => router.push(pageHref(ws, row.id)) },
      });
      setTitle('');
      onClose();
    } else {
      toast.success(t('examCreated'));
      router.push(pageHref(ws, row.id));
    }
  });
  const setColor = useSubjectColor(data.areaId);
  const homework = block.lessons.flatMap((l) => l.homework);
  const exams = [...new Map(block.lessons.flatMap((l) => l.exams).map((e) => [e.id, e])).values()];
  const periods = block.lessons.map((l) => l.period).filter((p) => p !== null);
  const color = colorVars(subject?.color);
  return (
    <div data-testid="lesson-details">
      <div
        className="flex items-start gap-2 px-3.5 pb-2 pt-3"
        style={{ borderTop: `4px solid ${color.fg}` }}
      >
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              'text-[16px] font-semibold leading-snug',
              block.state === 'cancelled' && 'line-through',
            )}
          >
            {block.title}
          </p>
          <StateBadge state={block.state} className="mt-1 block" />
        </div>
        <Link
          href={pageHref(ws, first.id)}
          className="flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] text-fg-muted hover:bg-hover touch:h-9"
          data-testid="lesson-open"
        >
          <Maximize2 className="size-3.5" />
          {t('notes')}
        </Link>
      </div>
      <div className="flex flex-col gap-1 px-3.5 pb-3">
        <Fact icon={Clock}>
          {fmt.day(block.day, { weekday: 'short', day: 'numeric', month: 'numeric' })},{' '}
          {clock(block.start)} – {clock(block.end)}
          {periods.length > 0 && (
            <span className="text-fg-muted">
              {' '}
              ({t('periods', { from: periods[0]!, to: periods.at(-1)!, n: periods.length })})
            </span>
          )}
        </Fact>
        {(first.room || first.originalRoom) && (
          <Fact icon={MapPin}>
            {first.room}
            {first.originalRoom !== first.room && <Was value={first.originalRoom} />}
          </Fact>
        )}
        {(first.teacher || first.originalTeacher) && (
          <Fact icon={User}>
            {first.teacher}
            {first.originalTeacher !== first.teacher && <Was value={first.originalTeacher} />}
          </Fact>
        )}
        {[...new Set([first.substitution, first.info])].filter(Boolean).map((x) => (
          <Fact key={x} icon={Info}>
            {x}
          </Fact>
        ))}
        {homework.map((h) => (
          <Fact key={h.id} icon={BookOpen}>
            <Link
              href={pageHref(ws, h.id)}
              className={cn('hover:underline', h.done && 'text-fg-subtle line-through')}
            >
              {h.title}
            </Link>
          </Fact>
        ))}
        {exams.map((e) => (
          <Fact key={e.id} icon={ClipboardCheck}>
            <Link href={pageHref(ws, e.id)} className="hover:underline">
              {e.title}
            </Link>
          </Fact>
        ))}
      </div>
      {data.canEdit && !isBreakBlock(block) && (
        <form
          method="post"
          className="flex flex-col gap-2 border-t border-border px-3.5 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim() && !create.isPending)
              create.mutate({ kind: 'homework', lessonId: first.id, title: title.trim() });
          }}
        >
          <div className="flex gap-1.5">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder={t('homeworkPlaceholder')}
              aria-label={t('addHomework')}
              className={cn(inputClass, 'h-8 min-w-0 flex-1 touch:h-10')}
              data-testid="lesson-homework-input"
            />
            <button
              type="submit"
              disabled={!title.trim() || create.isPending}
              className="h-8 shrink-0 rounded-md bg-accent px-2.5 text-[13px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-10"
              data-testid="lesson-homework-save"
            >
              {t('add')}
            </button>
          </div>
          <div className="flex items-center gap-1 text-[12px] text-fg-muted">
            {!exams.length && (
              <button
                type="button"
                className="flex h-7 items-center gap-1 rounded-md px-1.5 hover:bg-hover touch:h-9"
                disabled={create.isPending}
                onClick={() =>
                  create.mutate({
                    kind: 'exams',
                    lessonId: first.id,
                    untilLessonId: block.lessons.at(-1)!.id,
                    title: t('examOf', { subject: block.title }),
                  })
                }
                data-testid="lesson-add-exam"
              >
                <ClipboardCheck className="size-3.5" />
                {t('enterExam')}
              </button>
            )}
            {subject && (
              <button
                type="button"
                className="ml-auto flex h-7 items-center gap-1 rounded-md px-1.5 hover:bg-hover touch:h-9"
                onClick={() => setColors((c) => !c)}
                aria-expanded={colors}
                data-testid="lesson-color"
              >
                <Palette className="size-3.5" />
                {t('color')}
              </button>
            )}
          </div>
          {colors && subject && (
            <div className="flex flex-wrap gap-1.5" data-testid="lesson-colors">
              {SUBJECT_COLORS.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  aria-label={t('colorNumber', { n: i + 1 })}
                  aria-pressed={subject.color === c}
                  onClick={() => setColor.mutate({ subjectId: subject.id, color: c })}
                  className={cn(
                    'size-6 rounded-full touch:size-8',
                    subject.color === c &&
                      'ring-2 ring-accent ring-offset-2 ring-offset-bg-elevated',
                  )}
                  style={{ background: colorVars(c).fg }}
                  data-color={c}
                />
              ))}
            </div>
          )}
        </form>
      )}
    </div>
  );
}
