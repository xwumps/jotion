import { useSyncExternalStore } from 'react';

/**
 * Abschnitte der Seitenleiste (wie in Notion): Sortierung, Anzahl sichtbarer Einträge und
 * Reihenfolge der Abschnitte. Persönliche Vorlieben, daher nur im Browser gespeichert.
 */
export type SectionId = 'favorites' | 'recent' | 'TEAM' | 'PRIVATE' | 'SHARED';
export type SectionSort = 'manual' | 'alpha' | 'edited';
export interface SectionPref {
  sort: SectionSort;
  /** 0 = alle */
  limit: number;
}
interface State {
  prefs: Partial<Record<SectionId, SectionPref>>;
  order: SectionId[];
}

export const SECTION_LIMITS = [5, 10, 15, 20, 0] as const;
const DEFAULT_ORDER: SectionId[] = ['favorites', 'recent', 'TEAM', 'PRIVATE', 'SHARED'];
const DEFAULTS: Record<SectionId, SectionPref> = {
  favorites: { sort: 'manual', limit: 0 },
  recent: { sort: 'manual', limit: 10 },
  TEAM: { sort: 'manual', limit: 0 },
  PRIVATE: { sort: 'manual', limit: 0 },
  SHARED: { sort: 'manual', limit: 0 },
};
const KEY = 'jotion:sidebar-sections';
const EMPTY: State = { prefs: {}, order: DEFAULT_ORDER };
let state: State = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<State> | null;
    if (raw && typeof raw === 'object') {
      const order = Array.isArray(raw.order)
        ? raw.order.filter((s): s is SectionId => DEFAULT_ORDER.includes(s as SectionId))
        : [];
      // Fehlende Abschnitte (z. B. nach einem Update) hinten anhängen
      for (const s of DEFAULT_ORDER) if (!order.includes(s)) order.push(s);
      state = { prefs: raw.prefs && typeof raw.prefs === 'object' ? raw.prefs : {}, order };
    }
  } catch {
    /* ohne Speicher gelten die Standardwerte */
  }
}

function save(next: State) {
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* egal */
  }
  for (const l of listeners) l();
}

function useStore(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      load();
      return state;
    },
    () => EMPTY,
  );
}

export function useSectionPref(id: SectionId): SectionPref {
  const s = useStore();
  return { ...DEFAULTS[id], ...s.prefs[id] };
}

export function useSectionOrder(): SectionId[] {
  return useStore().order;
}

export function setSectionPref(id: SectionId, patch: Partial<SectionPref>): void {
  load();
  save({
    ...state,
    prefs: { ...state.prefs, [id]: { ...DEFAULTS[id], ...state.prefs[id], ...patch } },
  });
}

export function moveSection(id: SectionId, dir: -1 | 1): void {
  load();
  const order = [...state.order];
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j]!, order[i]!];
  save({ ...state, order });
}

/** Sortiert und begrenzt die Einträge eines Abschnitts. */
export function applySection<T extends { title: string; lastEditedAt?: string }>(
  items: T[],
  pref: SectionPref,
  locale?: string,
): { visible: T[]; all: T[]; hidden: number } {
  let all = items;
  if (pref.sort === 'alpha')
    all = [...items].sort((a, b) =>
      a.title.localeCompare(b.title, locale, { sensitivity: 'base' }),
    );
  else if (pref.sort === 'edited')
    all = [...items].sort((a, b) => (b.lastEditedAt ?? '').localeCompare(a.lastEditedAt ?? ''));
  const visible = pref.limit > 0 ? all.slice(0, pref.limit) : all;
  return { visible, all, hidden: all.length - visible.length };
}
