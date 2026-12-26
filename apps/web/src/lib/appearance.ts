import { useSyncExternalStore } from 'react';
import { APPEARANCE_KEY } from './appearance-script';

/**
 * Persönliche Darstellung: Akzentfarbe, Farbwelt, Banner und Abschnitte der Startseite. Liegt im
 * Browser wie Hell/Dunkel. Farben setzt `APPEARANCE_SCRIPT` schon vor dem ersten Zeichnen als
 * data-Attribute am <html>, die Werte dazu stehen in `styles/looks.css`.
 */
export const ACCENTS = [
  'blue',
  'purple',
  'pink',
  'red',
  'orange',
  'green',
  'teal',
  'graphite',
] as const;
export const LOOKS = ['classic', 'paper', 'ocean', 'forest', 'rose', 'contrast'] as const;
export const BANNERS = [
  'auto',
  'aurora',
  'sunset',
  'ocean',
  'forest',
  'candy',
  'night',
  'none',
] as const;
export const HOME_PARTS = ['today', 'smarthome', 'week', 'resume', 'recent', 'dashboard'] as const;

export interface Appearance {
  accent: (typeof ACCENTS)[number];
  look: (typeof LOOKS)[number];
  banner: (typeof BANNERS)[number];
  /** Ausgeblendete Abschnitte der Startseite */
  hidden: (typeof HOME_PARTS)[number][];
}

const KEY = APPEARANCE_KEY;
const DEFAULT: Appearance = { accent: 'blue', look: 'classic', banner: 'auto', hidden: [] };

const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

/** Gespeicherten Stand lesen; Unbekanntes fällt auf den Standard zurück */
export function parseAppearance(raw: string | null): Appearance {
  try {
    const v = JSON.parse(raw ?? '{}') as Partial<Record<keyof Appearance, unknown>> | null;
    return {
      accent: pick(ACCENTS, v?.accent, DEFAULT.accent),
      look: pick(LOOKS, v?.look, DEFAULT.look),
      banner: pick(BANNERS, v?.banner, DEFAULT.banner),
      hidden: Array.isArray(v?.hidden)
        ? HOME_PARTS.filter((p) => (v.hidden as unknown[]).includes(p))
        : [],
    };
  } catch {
    return DEFAULT;
  }
}

let state: Appearance | null = null;
const listeners = new Set<() => void>();

function changed(next: Appearance) {
  state = next;
  document.documentElement.dataset.accent = next.accent;
  document.documentElement.dataset.look = next.look;
  for (const l of listeners) l();
}

function read(): Appearance {
  if (state) return state;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    /* ohne Speicher gilt der Standard */
  }
  state = parseAppearance(raw);
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) changed(parseAppearance(e.newValue));
  });
  return state;
}

export function setAppearance(patch: Partial<Appearance>): void {
  const next = { ...read(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* gilt dann bis zum Neuladen */
  }
  changed(next);
}

export const useAppearance = (): Appearance =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => DEFAULT,
  );

/** Banner der Startseite; „auto“ richtet sich nach der Tageszeit */
export function bannerFor(banner: Appearance['banner'], hour: number): string {
  if (banner !== 'auto') return banner;
  if (hour < 5) return 'night';
  if (hour < 11) return 'sunset';
  if (hour < 17) return 'ocean';
  if (hour < 21) return 'aurora';
  return 'night';
}
