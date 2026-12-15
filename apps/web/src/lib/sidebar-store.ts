import { useSyncExternalStore } from 'react';
import { setMobileNav } from './mobile-nav-store';

/**
 * Seitenleiste auf großen Bildschirmen ein- und ausblenden (wie in Notion). Der Zustand bleibt
 * im Browser gespeichert. Auf schmalen Bildschirmen öffnet derselbe Knopf die ausklappbare Leiste.
 */
const KEY = 'jotion:sidebar-collapsed';
let collapsed = false;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const stored = window.localStorage.getItem(KEY);
    // 1.3.11: Tablet hochkant startet ohne Leiste, sonst bliebe für Tabellen kaum Platz.
    // Wer sie einblendet, behält sie (gespeichert).
    collapsed =
      stored === null
        ? window.matchMedia('(hover: none) and (min-width: 768px) and (max-width: 1023px)').matches
        : stored === '1';
  } catch {
    /* ohne Speicher bleibt die Leiste offen */
  }
}

export function setSidebarCollapsed(value: boolean): void {
  load();
  if (collapsed === value) return;
  collapsed = value;
  try {
    window.localStorage.setItem(KEY, value ? '1' : '0');
  } catch {
    /* egal */
  }
  for (const l of listeners) l();
}

/** Knopf "Seitenleiste": groß ein-/ausblenden, schmal ausklappen. */
export function toggleSidebar(): void {
  if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
    setMobileNav(true);
    return;
  }
  load();
  setSidebarCollapsed(!collapsed);
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      load();
      return collapsed;
    },
    () => false,
  );
}
