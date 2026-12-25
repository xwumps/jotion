import {
  BrainCircuit,
  CalendarCheck,
  CalendarCheck2,
  ChartNoAxesCombined,
  GalleryVerticalEnd,
  GraduationCap,
  Hash,
  ListChecks,
  Sun,
  Timer,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';
import { useSyncExternalStore } from 'react';

/**
 * Werkzeuge: größere Funktionen neben Seiten und Datenbanken. Sie stehen gesammelt unter
 * „Werkzeuge“ (Profil-Menü, Schnellsuche), damit die Hauptansicht schlank bleibt. Wer eines oft
 * braucht, heftet es an die Seitenleiste.
 *
 * Neues Werkzeug: hier eintragen, Route `app/(app)/w/[workspaceId]/tools/<id>/page.tsx` anlegen
 * und Texte unter `tools.items.<id>` (`name`, `hint`) ergänzen.
 */
export interface Tool {
  id: string;
  icon: LucideIcon;
  group: ToolGroup;
}
export const TOOL_GROUPS = ['plan', 'knowledge', 'learn'] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];

export const TOOLS: Tool[] = [
  { id: 'ai', icon: BrainCircuit, group: 'knowledge' },
  { id: 'graph', icon: Waypoints, group: 'knowledge' },
  { id: 'journal', icon: CalendarCheck, group: 'knowledge' },
  { id: 'tags', icon: Hash, group: 'knowledge' },
  { id: 'today', icon: Sun, group: 'plan' },
  { id: 'habits', icon: ListChecks, group: 'plan' },
  { id: 'insights', icon: ChartNoAxesCombined, group: 'plan' },
  { id: 'cards', icon: GalleryVerticalEnd, group: 'learn' },
  { id: 'study', icon: CalendarCheck2, group: 'learn' },
  { id: 'grades', icon: GraduationCap, group: 'learn' },
  { id: 'focus', icon: Timer, group: 'learn' },
];

export const toolHref = (ws: string, id?: string) => `/w/${ws}/tools${id ? `/${id}` : ''}`;

/* Angeheftete Werkzeuge: persönliche Vorliebe, nur im Browser gespeichert */
const KEY = 'jotion:pinned-tools';
const NONE: string[] = [];
let pinned: string[] | null = null;
const listeners = new Set<() => void>();

function read(): string[] {
  if (pinned) return pinned;
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    pinned = Array.isArray(raw) ? raw.filter((i) => TOOLS.some((t) => t.id === i)) : NONE;
  } catch {
    pinned = NONE;
  }
  return pinned;
}

export function togglePinnedTool(id: string): void {
  const now = read();
  pinned = now.includes(id) ? now.filter((i) => i !== id) : [...now, id];
  try {
    window.localStorage.setItem(KEY, JSON.stringify(pinned));
  } catch {
    /* ohne Speicher gilt es bis zum Neuladen */
  }
  for (const l of listeners) l();
}

export function usePinnedTools(): string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => NONE,
  );
}

/** Seiten mit einem Tag (ohne Raute) */
export const tagHref = (ws: string, tag: string) =>
  `${toolHref(ws, 'tags')}?tag=${encodeURIComponent(tag)}`;
