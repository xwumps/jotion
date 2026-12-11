'use client';

import type { PageIcon, PageIconColor } from '@jotion/shared';
import { useEffect, useState } from 'react';

/**
 * Suchdaten der Icon-Auswahl. Werden beim Build aus emojibase-data und @mdi/svg erzeugt
 * (scripts/icon-data.mjs) und erst geladen, wenn die Auswahl geöffnet wird.
 */

/** [Emoji, Gruppe, Name deutsch, Name englisch, Suchtext] */
export type EmojiEntry = [string, number, string, string, string];
export interface EmojiData {
  groups: { id: number; key: string; de: string; en: string }[];
  emojis: EmojiEntry[];
}
/** [Name, SVG-Pfad, Suchtext] */
export type MdiEntry = [string, string, string];

const cache = new Map<string, Promise<unknown>>();
function load<T>(file: string): Promise<T> {
  let p = cache.get(file);
  if (!p) {
    p = fetch(`/icon-data/${file}`).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
    p.catch(() => cache.delete(file));
    cache.set(file, p);
  }
  return p as Promise<T>;
}

export function useIconData<T>(file: 'emoji.json' | 'mdi.json', enabled: boolean) {
  const [state, setState] = useState<{ data: T | null; error: boolean }>({
    data: null,
    error: false,
  });
  useEffect(() => {
    if (!enabled || state.data) return;
    let alive = true;
    load<T>(file).then(
      (data) => alive && setState({ data, error: false }),
      () => alive && setState({ data: null, error: true }),
    );
    return () => {
      alive = false;
    };
  }, [file, enabled, state.data]);
  return state;
}

/** Alle Wörter der Suche müssen im Suchtext vorkommen. */
export function matches(search: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((w) => search.includes(w));
}

// ---------------------------------------------------------------- Zuletzt verwendet

const RECENT_KEY = 'jotion.recentIcons';
const RECENT_MAX = 20;
type RecentIcon = Extract<PageIcon, { type: 'emoji' | 'icon' }>;

export function readRecentIcons(): RecentIcon[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? (raw as RecentIcon[]).filter((x) => x && x.type) : [];
  } catch {
    return [];
  }
}

export function rememberIcon(icon: PageIcon): void {
  if (icon.type === 'file') return;
  const key = (i: RecentIcon) => (i.type === 'emoji' ? i.value : `${i.name}:${i.color}`);
  try {
    const next = [icon, ...readRecentIcons().filter((i) => key(i) !== key(icon))];
    localStorage.setItem(RECENT_KEY, JSON.stringify(next.slice(0, RECENT_MAX)));
  } catch {
    // Speicher nicht verfügbar: dann eben ohne Verlauf
  }
}

export type { PageIconColor };
