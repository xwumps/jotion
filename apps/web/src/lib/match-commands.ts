import type { LucideIcon } from 'lucide-react';

export interface Command {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  /** Weitere Suchwörter, durch Leerzeichen getrennt */
  words?: string;
  keys?: string;
  /** Zusatz rechts, z. B. eine Anzahl */
  note?: string;
}
/**
 * Passende Befehle zur Eingabe. Jedes eingetippte Wort muss ein Wort des Befehls beginnen, damit
 * beim normalen Suchen kaum Befehle dazwischenkommen. „>“ davor zeigt nur Befehle, auch alle.
 */
export function matchCommands(all: Command[], query: string, max = 4): Command[] {
  const only = query.startsWith('>');
  const parts = (only ? query.slice(1) : query)
    .trim()
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean);
  if (!parts.length) return only ? all : [];
  if (!only && parts.join('').length < 2) return [];
  const hits = all.filter((c) => {
    const words = `${c.label} ${c.words ?? ''}`.toLowerCase().split(/[\s-]+/);
    return parts.every((p) => words.some((w) => w.startsWith(p)));
  });
  return only ? hits : hits.slice(0, max);
}
