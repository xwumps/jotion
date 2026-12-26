'use client';

import {
  dutiesOn,
  familyToday,
  isoWeekday,
  type CardOverviewDto,
  type HabitDto,
  type LibrarySummaryDto,
  type MoneySummaryDto,
  type PlannerItemDto,
  type RecipeSummaryDto,
  type StudyPlanDto,
  type TrainingSummaryDto,
} from '@jotion/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { usePlannerWeek } from '@/components/tools/today/use-planner';
import { localDay, useHabits } from '@/components/tools/use-habits';
import { addDays } from '@/components/database/views/dates';
import { apiGet } from './api-client';
import { upcomingBirthdays } from './contacts';
import { focusDay, useFocus } from './focus-timer';
import { gradeStats, startTerm } from './grade-stats';
import { qk } from './query-keys';
import { useMoneyFormat, zone } from '@/components/tools/money/use-money';
import { lightsOn } from './smart-home';
import { useSmartHome } from '@/components/tools/smart-home/use-smart-home';
import { useBirthdays } from '@/components/tools/contacts/use-contacts';
import { useFamily } from '@/components/tools/family/use-family';
import { useMe } from '@/components/app/providers';
import { useGradeFormat, useGrades } from '@/components/tools/grades/use-grades';

/** Zum Abhaken: Aufgabe mit Spalte dafür oder To-do im Text; alles andere ist ein Termin */
export const isTask = (i: PlannerItemDto) => i.kind === 'todo' || !!i.check;

export interface DaySummary {
  today: string;
  items: PlannerItemDto[];
  overdue: PlannerItemDto[];
  /** Offene Aufgaben heute */
  tasks: number;
  /** Termine heute */
  events: number;
  habits: HabitDto[];
  habitsDone: number;
  /** Karten, die heute dran sind (fällige und neue bis zum Tageslimit) */
  cards: number;
  cardStreak: number;
  studyMinutes: number;
  focusMinutes: number;
  loading: boolean;
}

/** Stand des heutigen Tages aus allen Apps, für Startseite, Seitenleiste und Übersicht */
export function useDaySummary(ws: string): DaySummary {
  const today = localDay();
  const week = usePlannerWeek(ws, addDays(today, 1 - isoWeekday(today)));
  const habits = useHabits(ws).query;
  const cards = useQuery({
    queryKey: qk.cards(ws),
    queryFn: () => apiGet<CardOverviewDto>(`/workspaces/${ws}/cards`),
    staleTime: 60_000,
  });
  const study = useQuery({
    queryKey: qk.studyPlan(ws),
    queryFn: () => apiGet<StudyPlanDto>(`/workspaces/${ws}/study-plan`),
    staleTime: 60_000,
  });
  const focus = useFocus();
  const items = (week.data?.items ?? []).filter((i) => i.day <= today && i.endDay >= today);
  const planned = (habits.data ?? []).filter(
    (h) => !h.archived && h.weekdays.includes(isoWeekday(today)),
  );
  const decks = cards.data?.decks ?? [];
  const sum = (key: 'due' | 'fresh') => decks.reduce((n, d) => n + d[key], 0);
  return {
    today,
    items,
    overdue: week.data?.overdue ?? [],
    tasks: items.filter((i) => isTask(i) && !i.done).length,
    events: items.filter((i) => !isTask(i)).length,
    habits: planned,
    habitsDone: planned.filter((h) => h.checks.includes(today)).length,
    cards: sum('due') + Math.min(cards.data?.newLeft ?? 0, sum('fresh')),
    cardStreak: cards.data?.streak ?? 0,
    studyMinutes: (study.data?.open ?? [])
      .filter((o) => o.day === today)
      .reduce((n, o) => n + o.minutes, 0),
    focusMinutes: focus.done[focusDay()] ?? 0,
    loading: week.isLoading || habits.isLoading,
  };
}

export interface ToolStat {
  /** Kurze Zahl für die Seitenleiste, null wenn nichts offen ist */
  badge: number | null;
  /** Satz für die Übersicht */
  text: string;
  /** Fortschritt 0 bis 1 */
  progress?: number;
}

/** Was in den Apps gerade ansteht; Apps ohne Eintrag zeigen nur ihre Beschreibung */
export function useToolStats(ws: string): Partial<Record<string, ToolStat>> {
  const t = useTranslations('tools.stats');
  const d = useDaySummary(ws);
  const library = useQuery({
    queryKey: [...qk.library(ws), 'summary'],
    queryFn: () => apiGet<LibrarySummaryDto>(`/workspaces/${ws}/library/summary`),
    staleTime: 60_000,
  }).data;
  const recipes = useQuery({
    queryKey: [...qk.recipes(ws), 'summary', d.today],
    queryFn: () => apiGet<RecipeSummaryDto>(`/workspaces/${ws}/recipes/summary?day=${d.today}`),
    staleTime: 60_000,
  }).data;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const training = useQuery({
    queryKey: [...qk.training(ws), 'summary'],
    queryFn: () =>
      apiGet<TrainingSummaryDto>(`/workspaces/${ws}/training/summary?tz=${encodeURIComponent(tz)}`),
    staleTime: 60_000,
  }).data;
  const money = useQuery({
    queryKey: [...qk.money(ws), 'summary'],
    queryFn: () => apiGet<MoneySummaryDto | null>(`/workspaces/${ws}/money/summary?${zone()}`),
    staleTime: 60_000,
  }).data;
  const { money: amount } = useMoneyFormat(money?.currency ?? 'EUR');
  const grades = useGrades(ws).query.data;
  const average = grades ? gradeStats(grades, startTerm(grades.grades, d.today)).average : null;
  const { average: format } = useGradeFormat(grades?.scale ?? '1-6');
  const home = useSmartHome().data;
  const family = useFamily(ws, d.today, d.today).data;
  const me = useMe();
  const birthdays = upcomingBirthdays(useBirthdays(ws).data ?? [], d.today);
  const nextOne = birthdays[0];
  const open = d.tasks + d.overdue.length;
  const left = d.habits.length - d.habitsDone;
  const self = family?.people.find((p) => p.userId === me.user.id);
  const familyDay = family?.people.length ? familyToday(family, d.today) : null;
  return {
    today: { badge: null, text: t('day', { tasks: d.tasks, events: d.events }) },
    calendar: { badge: d.events || null, text: t('calendar', { events: d.events }) },
    tasks: { badge: open || null, text: t('today', { tasks: d.tasks, late: d.overdue.length }) },
    ...(d.habits.length && {
      habits: {
        badge: left || null,
        text: t('habits', { done: d.habitsDone, total: d.habits.length }),
        progress: d.habitsDone / d.habits.length,
      },
    }),
    ...(average !== null && {
      grades: { badge: null, text: t('grades', { average: format(average) }) },
    }),
    ...(money && {
      money: {
        badge: null,
        text: money.budget
          ? t(money.budget.left < 0 ? 'moneyOver' : 'moneyLeft', {
              amount: amount(Math.abs(money.budget.left)),
            })
          : t('moneySpent', { amount: amount(money.spent) }),
        ...(money.budget && {
          progress: Math.min(1, Math.max(0, money.budget.spent / money.budget.budget)),
        }),
      },
    }),
    cards: { badge: d.cards || null, text: t('cards', { count: d.cards }) },
    ...(library &&
      library.active + library.later > 0 && {
        library: {
          badge: library.active || null,
          text: t('library', { active: library.active, later: library.later }),
        },
      }),
    ...(recipes &&
      (recipes.recipes > 0 || recipes.shopping > 0) && {
        recipes: {
          badge: recipes.shopping || null,
          text: recipes.today
            ? t('recipesToday', { meal: recipes.today, shopping: recipes.shopping })
            : t('recipes', { recipes: recipes.recipes, shopping: recipes.shopping }),
        },
      }),
    ...(family &&
      familyDay && {
        family: {
          // Nur was man selbst noch zu tun hat
          badge:
            dutiesOn(family.chores, family.checks, d.today, d.today).filter(
              (x) => self && x.personId === self.id && !x.doneBy,
            ).length || null,
          text: t('family', familyDay),
        },
      }),
    ...((training?.started || training?.active) && {
      training: {
        // Ein laufendes Training wartet darauf, abgeschlossen zu werden
        badge: training.active ? 1 : null,
        text: t('training', { week: training.week, goal: training.goal }),
        progress: Math.min(1, training.week / training.goal),
      },
    }),
    ...(nextOne && {
      contacts: {
        badge: birthdays.filter((b) => b.next.days === 0).length || null,
        text: t('contacts', { name: nextOne.contact.name, days: nextOne.next.days }),
      },
    }),
    ...(d.studyMinutes && {
      study: { badge: null, text: t('study', { minutes: d.studyMinutes }) },
    }),
    ...(home?.entities.length &&
      !home.problem && {
        smarthome: {
          badge: null,
          text: t('smarthome', { count: lightsOn(home.entities).length }),
        },
      }),
    ...(d.focusMinutes && {
      focus: { badge: null, text: t('focus', { minutes: d.focusMinutes }) },
    }),
  };
}
