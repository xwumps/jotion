import {
  BrainCircuit,
  CalendarCheck,
  CalendarCheck2,
  CalendarDays,
  ChefHat,
  CircleCheckBig,
  ChartNoAxesCombined,
  Dumbbell,
  ContactRound,
  FolderOpen,
  GalleryVerticalEnd,
  GraduationCap,
  Hash,
  House,
  LibraryBig,
  ListChecks,
  PenTool,
  Sparkles,
  Sun,
  Timer,
  UsersRound,
  WalletCards,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';
import { useSyncExternalStore } from 'react';

/**
 * Apps: größere Funktionen neben Seiten und Datenbanken (im Code „tools“). Jede hat eine eigene
 * Farbe. Die wichtigsten stehen von Anfang an in der Seitenleiste, alle auf der Seite „Apps“.
 *
 * Neue App: hier eintragen, Route `app/(app)/w/[workspaceId]/tools/<id>/page.tsx` anlegen
 * und Texte unter `tools.items.<id>` (`name`, `hint`) ergänzen.
 */
export interface Tool {
  id: string;
  icon: LucideIcon;
  group: ToolGroup;
  /** Farbe der Kachel (Inhaltsfarbe aus den Design-Tokens) */
  color: ToolColor;
}
export type ToolColor =
  'blue' | 'green' | 'orange' | 'yellow' | 'red' | 'purple' | 'pink' | 'brown' | 'gray';
export const TOOL_GROUPS = ['plan', 'learn', 'knowledge'] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];

export const TOOLS: Tool[] = [
  { id: 'today', icon: Sun, group: 'plan', color: 'orange' },
  { id: 'calendar', icon: CalendarDays, group: 'plan', color: 'blue' },
  { id: 'tasks', icon: CircleCheckBig, group: 'plan', color: 'red' },
  { id: 'habits', icon: ListChecks, group: 'plan', color: 'green' },
  { id: 'family', icon: UsersRound, group: 'plan', color: 'orange' },
  { id: 'recipes', icon: ChefHat, group: 'plan', color: 'orange' },
  { id: 'training', icon: Dumbbell, group: 'plan', color: 'red' },
  { id: 'money', icon: WalletCards, group: 'plan', color: 'green' },
  { id: 'insights', icon: ChartNoAxesCombined, group: 'plan', color: 'purple' },
  { id: 'contacts', icon: ContactRound, group: 'plan', color: 'pink' },
  { id: 'smarthome', icon: House, group: 'plan', color: 'blue' },
  { id: 'cards', icon: GalleryVerticalEnd, group: 'learn', color: 'pink' },
  { id: 'grades', icon: GraduationCap, group: 'learn', color: 'green' },
  { id: 'study', icon: CalendarCheck2, group: 'learn', color: 'blue' },
  { id: 'focus', icon: Timer, group: 'learn', color: 'red' },
  { id: 'boards', icon: PenTool, group: 'knowledge', color: 'orange' },
  { id: 'journal', icon: CalendarCheck, group: 'knowledge', color: 'red' },
  { id: 'library', icon: LibraryBig, group: 'knowledge', color: 'yellow' },
  { id: 'assistant', icon: Sparkles, group: 'knowledge', color: 'purple' },
  { id: 'files', icon: FolderOpen, group: 'knowledge', color: 'brown' },
  { id: 'ai', icon: BrainCircuit, group: 'knowledge', color: 'purple' },
  { id: 'graph', icon: Waypoints, group: 'knowledge', color: 'blue' },
  { id: 'tags', icon: Hash, group: 'knowledge', color: 'brown' },
];

export const toolHref = (ws: string, id?: string) => `/w/${ws}/tools${id ? `/${id}` : ''}`;

/* Apps in der Seitenleiste: persönliche Vorliebe, nur im Browser gespeichert */
const KEY = 'jotion:apps';
/** Bis 1.3.16: selbst angeheftete Werkzeuge, ohne Vorauswahl */
const OLD_KEY = 'jotion:pinned-tools';
const START = ['today', 'calendar', 'tasks', 'habits', 'cards', 'journal'];
const known = (ids: unknown): string[] =>
  Array.isArray(ids) ? TOOLS.map((t) => t.id).filter((id) => ids.includes(id)) : [];
let pinned: string[] | null = null;
const listeners = new Set<() => void>();

function read(): string[] {
  if (pinned) return pinned;
  try {
    const now = window.localStorage.getItem(KEY);
    pinned = now
      ? known(JSON.parse(now))
      : known([...START, ...JSON.parse(window.localStorage.getItem(OLD_KEY) ?? '[]')]);
  } catch {
    pinned = START;
  }
  return pinned;
}

export function togglePinnedTool(id: string): void {
  const now = read();
  pinned = now.includes(id) ? now.filter((i) => i !== id) : known([...now, id]);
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
    () => START,
  );
}

/** Seiten mit einem Tag (ohne Raute) */
export const tagHref = (ws: string, tag: string) =>
  `${toolHref(ws, 'tags')}?tag=${encodeURIComponent(tag)}`;
