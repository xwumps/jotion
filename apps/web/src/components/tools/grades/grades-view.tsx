'use client';

import {
  gradeDistribution,
  gradeRange,
  reaches,
  schoolTerm,
  type GradeDto,
  type GradesDto,
  type GradeSubjectDto,
} from '@jotion/shared';
import {
  ArrowLeftRight,
  Check,
  Download,
  GraduationCap,
  Lock,
  MoreHorizontal,
  Plus,
  Target,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  averageTrend,
  gradeStats,
  inTerm,
  termOptions,
  type SubjectStats,
} from '@/lib/grade-stats';
import { colorVars } from '../../school/use-school';
import { dayKey } from '../../ui/date-picker';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../ui/menu';
import { Select } from '../../ui/select';
import { Bars } from '../charts/bars';
import { Segmented } from '../charts/segmented';
import { Sparkline, TrendChart } from '../charts/trend-chart';
import { ToolPage } from '../tool-page';
import { AbiView } from './abi-view';
import { GradeDialog } from './grade-dialog';
import { SubjectDialog } from './subject-dialog';
import { card, cardTitle, GradeList, SubjectDetail } from './subject-detail';
import { GREEN, primary, secondary, useGradeFormat, useGrades, type GradesApi } from './use-grades';

/** Persönlicher Notenmanager: Übersicht, ein Fach (?subject=) und Abi-Rechner (?tab=abi) */
export function GradesView({ ws }: { ws: string }) {
  const t = useTranslations('grades');
  const api = useGrades(ws);
  const data = api.query.data;
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const [chosen, setTerm] = useState<string | null>(null);
  const [grade, setGrade] = useState<GradeDto | 'new' | null>(null);
  const [settings, setSettings] = useState<GradeSubjectDto | 'new' | null>(null);
  const tab = params.get('tab') === 'abi' ? 'abi' : 'grades';
  const subject = data?.subjects.find((s) => s.id === params.get('subject'));
  const has = Boolean(data?.subjects.length);

  const today = dayKey(new Date());
  const { terms, years } = termOptions(data?.grades ?? [], today);
  // Zuerst das laufende Schuljahr; ohne Noten darin oder mit Noten ohne Datum alles
  const year = schoolTerm(today).schoolYear;
  const all = data?.grades ?? [];
  const term =
    chosen ?? (all.some((g) => inTerm(g, year)) && all.every((g) => g.day) ? year : 'all');
  const termLabel = (key: string) => {
    const [year, half] = key.split('-');
    return key === 'all'
      ? t('allTime')
      : half
        ? t('term', { half, year: year! })
        : t('year', { year: year! });
  };

  return (
    <ToolPage
      ws={ws}
      id="grades"
      actions={
        has && (
          <>
            <Menu>
              <MenuTrigger asChild>
                <IconButton className="size-8" aria-label={t('more')} data-testid="grades-menu">
                  <MoreHorizontal />
                </IconButton>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem
                  icon={Plus}
                  onSelect={() => setSettings('new')}
                  data-testid="grades-new-subject"
                >
                  {t('newSubject')}
                </MenuItem>
                <MenuItem
                  icon={ArrowLeftRight}
                  onSelect={() =>
                    api.profile.mutate({ scale: data!.scale === '1-6' ? '0-15' : '1-6' })
                  }
                  data-testid="grades-switch-scale"
                >
                  {t(data!.scale === '1-6' ? 'toPoints' : 'toGrades')}
                </MenuItem>
              </MenuContent>
            </Menu>
            {/* In einem Fach steht der Knopf neben dem Namen */}
            {!subject && (
              <button
                type="button"
                className={primary}
                onClick={() => setGrade('new')}
                data-testid="grades-new"
              >
                <Plus />
                {t('grade')}
              </button>
            )}
          </>
        )
      }
    >
      {data && !has && <Empty data={data} api={api} onNew={() => setSettings('new')} />}
      {data && has && (
        <>
          {!subject && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <Segmented
                value={tab}
                options={[
                  { value: 'grades', label: t('overview') },
                  { value: 'abi', label: t('abi.title') },
                ]}
                onChange={(v) => router.replace(v === 'abi' ? `${path}?tab=abi` : path)}
                label={t('view')}
                testId="grades-tab"
              />
              {tab === 'grades' && (
                <Select
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  className={`${inputClass} !h-8 !w-auto touch:!h-10`}
                  aria-label={t('period')}
                  data-testid="grades-term"
                >
                  <option value="all">{termLabel('all')}</option>
                  {terms.map((k) => (
                    <option key={k} value={k}>
                      {termLabel(k)}
                    </option>
                  ))}
                  {years.map((k) => (
                    <option key={k} value={k}>
                      {termLabel(k)}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          )}
          {subject ? (
            <SubjectDetail
              key={subject.id}
              data={data}
              stats={gradeStats(data, term).subjects.find((s) => s.subject.id === subject.id)!}
              term={term}
              termLabel={termLabel(term)}
              back={path}
              api={api}
              onAdd={() => setGrade('new')}
              onEdit={setGrade}
              onSettings={() => setSettings(subject)}
            />
          ) : tab === 'abi' ? (
            <AbiView data={data} api={api} />
          ) : (
            <Overview
              data={data}
              term={term}
              termLabel={termLabel(term)}
              api={api}
              path={path}
              onEdit={setGrade}
              onNew={() => setSettings('new')}
            />
          )}
        </>
      )}
      {data && grade && (
        <GradeDialog
          api={api}
          scale={data.scale}
          subjects={data.subjects}
          subjectId={subject?.id ?? null}
          grade={grade === 'new' ? null : grade}
          onClose={() => setGrade(null)}
        />
      )}
      {data && settings && (
        <SubjectDialog
          api={api}
          subject={settings === 'new' ? null : settings}
          used={data.subjects.map((s) => s.color)}
          onClose={() => setSettings(null)}
          onDeleted={() => router.replace(path)}
        />
      )}
    </ToolPage>
  );
}

function Empty({ data, api, onNew }: { data: GradesDto; api: GradesApi; onNew: () => void }) {
  const t = useTranslations('grades');
  const { missing } = data.school;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 pb-24 text-center">
      <span className="flex size-16 items-center justify-center rounded-2xl bg-[var(--cb-green)] text-[var(--c-green)]">
        <GraduationCap className="size-8" />
      </span>
      <div>
        <h2 className="text-[20px] font-semibold tracking-tight">{t('emptyTitle')}</h2>
        <p className="mx-auto mt-1.5 max-w-[420px] text-balance text-[15px] text-fg-muted">
          {t('emptyText')}
        </p>
      </div>
      <Segmented
        value={data.scale}
        options={[
          { value: '1-6', label: t('scale16') },
          { value: '0-15', label: t('scale15') },
        ]}
        onChange={(scale) => api.profile.mutate({ scale })}
        label={t('scale')}
        testId="grades-scale"
      />
      <div className="flex flex-wrap justify-center gap-2">
        {missing > 0 && (
          <button
            type="button"
            className={primary}
            disabled={api.importSubjects.isPending}
            onClick={() => api.importSubjects.mutate()}
            data-testid="grades-import"
          >
            <Download />
            {t('importSubjects', { count: missing })}
          </button>
        )}
        <button
          type="button"
          className={missing > 0 ? secondary : primary}
          onClick={onNew}
          data-testid="grades-new-subject"
        >
          <Plus />
          {t('firstSubject')}
        </button>
      </div>
      <Private />
    </div>
  );
}

function Private() {
  const t = useTranslations('grades');
  return (
    <p className="flex items-center justify-center gap-1.5 text-[12px] text-fg-subtle">
      <Lock className="size-3.5" />
      {t('private')}
    </p>
  );
}

function Overview({
  data,
  term,
  termLabel,
  api,
  path,
  onEdit,
  onNew,
}: {
  data: GradesDto;
  term: string;
  termLabel: string;
  api: GradesApi;
  path: string;
  onEdit: (g: GradeDto) => void;
  onNew: () => void;
}) {
  const t = useTranslations('grades');
  const fmt = useGradeFormat(data.scale);
  const { subjects, average } = gradeStats(data, term);
  const trend = averageTrend(subjects.filter((s) => s.subject.counts));
  const grades = subjects
    .flatMap((s) => s.grades)
    .sort((a, b) => (b.day ?? '').localeCompare(a.day ?? ''));
  const graded = subjects.filter((s) => s.average !== null);
  const best = [...graded].sort((a, b) =>
    reaches(a.average!, b.average!, data.scale) ? -1 : 1,
  )[0];
  const spread = gradeDistribution(
    grades.map((g) => g.value),
    data.scale,
  );
  return (
    <>
      <section
        className="grid items-center gap-5 rounded-2xl bg-[color-mix(in_srgb,var(--c-green)_7%,transparent)] p-5 sm:grid-cols-[190px_1fr]"
        data-testid="grades-hero"
      >
        <div>
          <p className="text-[13px] text-fg-muted">{t('total')}</p>
          <p
            className="mt-1 text-[52px] font-semibold leading-none tracking-tight"
            data-testid="grades-average"
          >
            {fmt.average(average)}
          </p>
          <p className="mt-2 text-[13px] text-fg-muted">
            {termLabel} · {t('count', { count: grades.length })}
          </p>
          {best && graded.length > 1 && (
            <p className="mt-3 text-[13px] text-fg-muted">
              {t.rich('best', {
                name: best.subject.name,
                average: fmt.average(best.average),
                b: (c) => <span className="font-medium text-fg">{c}</span>,
              })}
            </p>
          )}
        </div>
        {trend.length > 1 ? (
          <TrendChart
            line={trend}
            range={gradeRange(data.scale)}
            inverted={data.scale === '1-6'}
            color={GREEN}
            format={fmt.average}
            formatDay={fmt.day}
            label={t('trendLabel', { name: t('total') })}
            height={170}
          />
        ) : (
          <p className="text-balance text-[14px] text-fg-muted">
            {t(grades.length ? 'trendSoon' : 'noGrades')}
          </p>
        )}
      </section>

      {(data.school.missing > 0 || data.school.shared) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-[13px] text-fg-muted">
          {data.school.shared && <p>{t('schoolShared')}</p>}
          {data.school.missing > 0 && (
            <button
              type="button"
              className="rounded-md px-1.5 py-1 text-accent hover:bg-hover"
              onClick={() => api.importSubjects.mutate()}
              data-testid="grades-import"
            >
              {t('importMore', { count: data.school.missing })}
            </button>
          )}
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2" data-testid="grades-subjects">
        {subjects.map((s) => (
          <SubjectCard
            key={s.subject.id}
            stats={s}
            data={data}
            href={`${path}?subject=${s.subject.id}`}
          />
        ))}
        <button
          type="button"
          onClick={onNew}
          className="flex min-h-[84px] items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border text-[14px] text-fg-muted transition-colors hover:bg-hover"
          data-testid="grades-add-subject"
        >
          <Plus className="size-4" />
          {t('newSubject')}
        </button>
      </div>

      {grades.length > 0 && (
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          <section className={card}>
            <h3 className={`${cardTitle} mb-2`}>{t('latest')}</h3>
            <GradeList grades={grades.slice(0, 5)} data={data} names onEdit={onEdit} />
          </section>
          <section className={card} data-testid="grades-spread">
            <h3 className={`${cardTitle} mb-4`}>{t('spread')}</h3>
            <Bars
              bars={spread.map((b) => ({
                key: b.key,
                label: String(b.key),
                value: b.count,
                title: t('spreadBar', { grade: b.key, count: b.count }),
              }))}
              color={GREEN}
              height={170}
              values
              label={t('spread')}
            />
          </section>
        </div>
      )}
      <div className="mt-8">
        <Private />
      </div>
    </>
  );
}

function SubjectCard({
  stats,
  data,
  href,
}: {
  stats: SubjectStats;
  data: GradesDto;
  href: string;
}) {
  const t = useTranslations('grades');
  const fmt = useGradeFormat(data.scale);
  const { subject, grades, average } = stats;
  const tint = colorVars(subject.color);
  const reached =
    subject.target !== null && average !== null && reaches(average, subject.target, data.scale);
  return (
    <Link
      href={href}
      className="group relative flex items-center gap-3 overflow-hidden rounded-2xl border border-border p-4 pl-5 transition-[box-shadow,border-color] duration-200 hover:border-transparent hover:shadow-popover"
      data-testid="grade-subject-card"
      data-name={subject.name}
    >
      <span
        className="absolute inset-y-0 left-0 w-1.5"
        style={{ background: tint.fg }}
        aria-hidden
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{subject.name}</span>
        <span className="mt-0.5 flex items-center gap-1 text-[12px] text-fg-muted">
          {subject.target === null || average === null ? (
            t('count', { count: grades.length })
          ) : (
            <>
              {reached ? (
                <Check className="size-3.5 text-[var(--c-green)]" />
              ) : (
                <Target className="size-3.5" />
              )}
              {t(reached ? 'goalReached' : 'goalOpen', { goal: fmt.number(subject.target) })}
            </>
          )}
        </span>
      </span>
      <Sparkline
        values={averageTrend([stats]).map((p) => p.value)}
        inverted={data.scale === '1-6'}
        color={tint.fg}
      />
      <span className="w-14 text-right text-[22px] font-semibold tabular-nums tracking-tight">
        {fmt.average(average)}
      </span>
    </Link>
  );
}
