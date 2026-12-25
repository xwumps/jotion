'use client';

import { useSyncExternalStore } from 'react';
import { CALENDAR_VIEWS, type CalendarViewId } from './calendar';

/** Einstellungen des Kalenders: persönliche Vorliebe je Workspace, nur im Browser gespeichert */
export interface CalendarPrefs {
  view: CalendarViewId | null;
  /** Ausgeblendete Kalender */
  hidden: string[];
  /** Selbst gewählte Farben */
  colors: Record<string, string>;
  /** Kalender, in den zuletzt ein Eintrag kam */
  last: string | null;
}
const NONE: CalendarPrefs = { view: null, hidden: [], colors: {}, last: null };
const cache = new Map<string, CalendarPrefs>();
const listeners = new Set<() => void>();
const keyOf = (ws: string) => `jotion:calendar:${ws}`;

function read(ws: string): CalendarPrefs {
  const known = cache.get(ws);
  if (known) return known;
  let prefs = NONE;
  try {
    const raw = JSON.parse(window.localStorage.getItem(keyOf(ws)) ?? '{}') as CalendarPrefs;
    prefs = {
      view: CALENDAR_VIEWS.includes(raw.view as CalendarViewId) ? raw.view : null,
      hidden: Array.isArray(raw.hidden) ? raw.hidden : [],
      colors: raw.colors && typeof raw.colors === 'object' ? raw.colors : {},
      last: typeof raw.last === 'string' ? raw.last : null,
    };
  } catch {
    /* unlesbar: Standard */
  }
  cache.set(ws, prefs);
  return prefs;
}

export function setCalendarPrefs(ws: string, change: Partial<CalendarPrefs>): void {
  const next = { ...read(ws), ...change };
  cache.set(ws, next);
  try {
    window.localStorage.setItem(keyOf(ws), JSON.stringify(next));
  } catch {
    /* ohne Speicher gilt es bis zum Neuladen */
  }
  for (const l of listeners) l();
}

export const useCalendarPrefs = (ws: string): CalendarPrefs =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => read(ws),
    () => NONE,
  );
