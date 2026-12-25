'use client';

import { libraryProgress, type BoardSummaryDto } from '@jotion/shared';
import { useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { apiGet } from '@/lib/api-client';
import { pageHref, relativeTime } from '@/lib/format';
import { averageTrend, gradeStats, startTerm } from '@/lib/grade-stats';
import { libraryHref, shelf } from '@/lib/library';
import { qk } from '@/lib/query-keys';
import { toolHref } from '@/lib/tools';
import { parseElements } from '../boards/board-store';
import { BoardPicture } from '../boards/element-view';
import { Sparkline } from '../tools/charts/trend-chart';
import { useGradeFormat, useGrades } from '../tools/grades/use-grades';
import { Cover } from '../tools/library/cover';
import { useProgressText } from '../tools/library/library-view';
import { useLibrary } from '../tools/library/use-library';
import { Tile } from './home-today';

/** Weitermachen, wo man war: Angefangenes, Noten und das letzte Whiteboard. Nur, was es gibt. */
export function HomeResume({ ws, today }: { ws: string; today: string }) {
  const t = useTranslations('home');
  const locale = useLocale();
  const untitled = useTranslations('common')('untitled');
  const library = useLibrary(ws).data;
  const progressText = useProgressText();
  const grades = useGrades(ws).query.data;
  const fmt = useGradeFormat(grades?.scale ?? '1-6');
  const boards = useQuery({
    queryKey: qk.boards(ws),
    queryFn: () => apiGet<BoardSummaryDto[]>(`/workspaces/${ws}/boards`),
    staleTime: 60_000,
  }).data;

  const reading = shelf(library?.items ?? [], 'active').slice(0, 3);
  const stats = grades ? gradeStats(grades, startTerm(grades.grades, today)) : null;
  const trend = averageTrend(stats?.subjects.filter((s) => s.subject.counts) ?? []);
  const board = boards?.find((b) => b.count > 0);
  if (!reading.length && stats?.average == null && !board) return null;

  return (
    <section className="mt-10" aria-labelledby="resume-title" data-testid="home-resume">
      <h2
        id="resume-title"
        className="mb-3 flex items-center gap-1.5 text-[13px] font-medium text-fg-muted"
      >
        <Play className="size-3.5" />
        {t('resume')}
      </h2>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {reading.length > 0 && (
          <Tile ws={ws} id="library">
            <ul className="flex flex-col gap-2.5">
              {reading.map((item) => (
                <li key={item.id}>
                  <Link
                    href={libraryHref(ws, item.id)}
                    className="group/i flex items-center gap-3"
                    data-testid="home-library-item"
                  >
                    <Cover
                      item={item}
                      small
                      className="!aspect-square size-10 shrink-0 rounded-md"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] group-hover/i:underline">
                        {item.title}
                      </span>
                      <span className="mt-1 flex items-center gap-2 text-[12px] text-fg-muted">
                        <span className="h-1 min-w-10 flex-1 overflow-hidden rounded-full bg-active">
                          <span
                            className="block h-full rounded-full bg-[var(--app)]"
                            style={{ width: `${(libraryProgress(item) ?? 0) * 100}%` }}
                          />
                        </span>
                        {progressText(item)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Tile>
        )}
        {stats && stats.average !== null && (
          <Tile ws={ws} id="grades">
            <Link href={toolHref(ws, 'grades')} className="my-auto flex items-end gap-4">
              <span>
                <span className="block text-[34px] font-bold leading-none tabular-nums">
                  {fmt.average(stats.average)}
                </span>
                <span className="mt-1 block text-[13px] text-fg-muted">
                  {t('average', { count: stats.subjects.filter((s) => s.grades.length).length })}
                </span>
              </span>
              <span className="ml-auto">
                <Sparkline
                  values={trend.map((p) => p.value)}
                  inverted={grades!.scale === '1-6'}
                  color="var(--app)"
                />
              </span>
            </Link>
          </Tile>
        )}
        {board && (
          <Tile ws={ws} id="boards" note={relativeTime(board.lastEditedAt, locale)}>
            <Link
              href={pageHref(ws, board.pageId)}
              className="block overflow-hidden rounded-lg border border-border bg-[var(--board-bg)] p-2"
              aria-label={board.title || untitled}
              data-testid="home-board"
            >
              <BoardPicture
                elements={parseElements(board.preview)}
                className="h-[104px] w-full"
                tiny
              />
            </Link>
          </Tile>
        )}
      </div>
    </section>
  );
}
