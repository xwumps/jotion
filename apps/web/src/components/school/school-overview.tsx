'use client';

import type { Widget } from '@jotion/shared';
import { BookOpen, ClipboardCheck, GraduationCap, LayoutGrid } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { pageHref } from '@/lib/format';
import { useDashboard, useSaveDashboard } from '../dashboard/use-dashboard';
import { newWidget } from '../dashboard/widget-sizes';
import { ExamsCard, GradesCard, HomeworkCard, SchoolNow } from './school-cards';
import { Timetable } from './timetable';
import { useSchoolAgenda, useSchoolAreas } from './use-school';

function Card({
  title,
  icon: Icon,
  href,
  children,
}: {
  title: string;
  icon: typeof BookOpen;
  href?: string;
  children: ReactNode;
}) {
  const t = useTranslations('school');
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-border bg-bg-elevated">
      <div className="flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium text-fg-muted">
        <Icon className="size-3.5" />
        <h3>{title}</h3>
        {href && (
          <Link href={href} className="ml-auto font-normal text-fg-subtle hover:underline">
            {t('showAll')}
          </Link>
        )}
      </div>
      <div className="max-h-[280px] overflow-y-auto px-2 pb-2">{children}</div>
    </section>
  );
}

/** Kopf der Seite "Schule": Stundenplan, Hausaufgaben, Klausuren und Noten auf einen Blick */
export function SchoolOverview({ ws, pageId }: { ws: string; pageId: string }) {
  const areas = useSchoolAreas(ws);
  const area = areas.data?.find((a) => a.pageId === pageId);
  return area ? <Overview ws={ws} areaId={area.id} /> : null;
}

function Overview({ ws, areaId }: { ws: string; areaId: string }) {
  const t = useTranslations('school');
  const agenda = useSchoolAgenda(areaId);
  const db = agenda.data?.databases;
  return (
    <div className="@container mb-6 mt-3 text-[14px] lg:-mx-14" data-testid="school-overview">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SchoolNow areaId={areaId} />
        <AddToDashboard ws={ws} areaId={areaId} />
      </div>
      <section className="rounded-xl border border-border bg-bg-elevated p-3">
        <Timetable ws={ws} areaId={areaId} />
      </section>
      <div className="mt-3 grid gap-3 @[560px]:grid-cols-2 @[800px]:grid-cols-3">
        <Card title={t('cards.homework')} icon={BookOpen} href={db && pageHref(ws, db.homework)}>
          <HomeworkCard ws={ws} areaId={areaId} />
        </Card>
        <Card title={t('cards.exams')} icon={ClipboardCheck} href={db && pageHref(ws, db.exams)}>
          <ExamsCard ws={ws} areaId={areaId} />
        </Card>
        <Card title={t('cards.grades')} icon={GraduationCap}>
          <GradesCard ws={ws} areaId={areaId} />
        </Card>
      </div>
    </div>
  );
}

/** Stundenplan und Hausaufgaben mit einem Klick auf die eigene Startseite legen */
function AddToDashboard({ ws, areaId }: { ws: string; areaId: string }) {
  const t = useTranslations('school');
  const q = useDashboard(ws, 'personal');
  const save = useSaveDashboard(ws, 'personal');
  if (!q.data || q.data.widgets.some((w) => w.type === 'timetable')) return null;
  const add = () => {
    const plan: Widget = { ...newWidget('timetable', 0), schoolAreaId: areaId };
    const homework: Widget = { ...newWidget('homework', plan.h), schoolAreaId: areaId };
    const exams: Widget = { ...newWidget('exams', plan.h), x: 6, schoolAreaId: areaId };
    const offset = plan.h + homework.h;
    save.mutate(
      [plan, homework, exams, ...q.data.widgets.map((w) => ({ ...w, y: w.y + offset }))],
      { onSuccess: () => toast.success(t('addedToHome')) },
    );
  };
  return (
    <button
      type="button"
      onClick={add}
      disabled={save.isPending}
      className="flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-[13px] text-fg-muted hover:bg-hover touch:h-9"
      data-testid="school-add-to-home"
    >
      <LayoutGrid className="size-3.5" />
      {t('addToHome')}
    </button>
  );
}
