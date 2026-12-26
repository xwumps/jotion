import type { TrainingEntry } from '@jotion/shared';
import { toolHref } from './tools';

export const sessionHref = (ws: string) => `${toolHref(ws, 'training')}/session`;

/** Zahl mit Komma oder Punkt; null, wenn es keine ist */
export function parseNumber(text: string): number | null {
  const s = text.trim().replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : null;
}

/** "25" sind Minuten, "25:30" Minuten und Sekunden, "1:05:00" Stunden; Ergebnis in Sekunden */
export function parseDuration(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length === 1) {
    const minutes = parseNumber(parts[0]!);
    return minutes ? Math.round(minutes * 60) : null;
  }
  if (parts.length > 3 || parts.some((p) => !/^\d{1,3}$/.test(p))) return null;
  if (parts.slice(1).some((p) => Number(p) > 59)) return null;
  return parts.reduce((n, p) => n * 60 + Number(p), 0) || null;
}

/** 45 → "0:45", 3900 → "1:05:00"; liest parseDuration wieder ein */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

export interface SetPlace {
  entry: number;
  set: number;
}

/** Nächster offener Satz: erst in derselben Übung, dann in den folgenden, zuletzt von vorn */
export function nextOpen(entries: TrainingEntry[], from: number): SetPlace | null {
  for (let i = 0; i < entries.length; i++) {
    const entry = (from + i) % entries.length;
    const set = entries[entry]!.sets.findIndex((s) => !s.done);
    if (set >= 0) return { entry, set };
  }
  return null;
}

export const countSets = (entries: TrainingEntry[]) => {
  const sets = entries.flatMap((e) => e.sets);
  return { done: sets.filter((s) => s.done).length, total: sets.length };
};
