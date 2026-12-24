import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Fokus-Timer (Pomodoro). Der Stand liegt im Browser und überlebt Seitenwechsel und Neuladen:
 * gespeichert wird der Endzeitpunkt, nicht die Restzeit.
 */
export type FocusPhase = 'work' | 'break';
export interface FocusState {
  phase: FocusPhase;
  /** Endzeit in ms, solange der Timer läuft */
  endsAt: number | null;
  /** Restzeit in ms, solange er angehalten ist */
  left: number;
  work: number;
  rest: number;
  /** Woran gearbeitet wird */
  task: string;
  /** Geschaffte Minuten je Tag (JJJJ-MM-TT) */
  done: Record<string, number>;
}

const KEY = 'jotion:focus';
const MIN = 60_000;
const DEFAULT: FocusState = {
  phase: 'work',
  endsAt: null,
  left: 25 * MIN,
  work: 25,
  rest: 5,
  task: '',
  done: {},
};
let state: FocusState | null = null;
const listeners = new Set<() => void>();

export const focusDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function parse(raw: string | null): FocusState {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<FocusState> | null;
    return v && typeof v === 'object' ? { ...DEFAULT, ...v } : DEFAULT;
  } catch {
    return DEFAULT;
  }
}
function read(): FocusState {
  if (typeof window === 'undefined') return DEFAULT;
  if (!state) {
    try {
      state = parse(window.localStorage.getItem(KEY));
    } catch {
      state = DEFAULT;
    }
    // Andere Tabs zeigen denselben Timer
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY) return;
      state = parse(e.newValue);
      for (const l of listeners) l();
    });
  }
  return state;
}
function set(patch: Partial<FocusState>) {
  state = { ...read(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ohne Speicher läuft er bis zum Neuladen */
  }
  for (const l of listeners) l();
}

const length = (s: FocusState, phase = s.phase) => (phase === 'work' ? s.work : s.rest) * MIN;
export const focusLeft = (s: FocusState, now: number) =>
  s.endsAt ? Math.max(0, s.endsAt - now) : s.left;

/** Nächste Phase nach Ablauf; Arbeitszeit zählt zum Tag, an dem sie endet (rein, für Tests) */
export function nextPhase(s: FocusState, now: number): FocusState {
  const day = focusDay(new Date(s.endsAt ?? now));
  const phase: FocusPhase = s.phase === 'work' ? 'break' : 'work';
  return {
    ...s,
    phase,
    endsAt: null,
    left: length(s, phase),
    // Nur die letzten 60 Tage aufheben
    done:
      s.phase === 'work'
        ? Object.fromEntries(
            Object.entries({ ...s.done, [day]: (s.done[day] ?? 0) + s.work })
              .sort()
              .slice(-60),
          )
        : s.done,
  };
}

export const focus = {
  start: () => set({ endsAt: Date.now() + read().left }),
  pause: () => set({ left: focusLeft(read(), Date.now()), endsAt: null }),
  reset: () => set({ endsAt: null, phase: 'work', left: read().work * MIN }),
  skip: () => {
    const s = read();
    const phase: FocusPhase = s.phase === 'work' ? 'break' : 'work';
    set({ endsAt: null, phase, left: length(s, phase) });
  },
  setTask: (task: string) => set({ task }),
  setLengths: (work: number, rest: number) => {
    const s = read();
    const next = { ...s, work, rest };
    set({ work, rest, ...(s.endsAt ? {} : { left: length(next) }) });
  },
  /** Ablauf verbuchen. Nur der erste Aufruf je Endzeit zählt (mehrere Tabs). */
  finish: (endsAt: number): boolean => {
    try {
      state = parse(window.localStorage.getItem(KEY));
    } catch {
      /* Stand aus dem Speicher dieser Seite */
    }
    const s = read();
    if (s.endsAt !== endsAt) {
      for (const l of listeners) l();
      return false;
    }
    set(nextPhase(s, Date.now()));
    return true;
  },
};

export function useFocus(): FocusState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => DEFAULT,
  );
}

/** Restzeit in Sekunden, tickt nur, solange der Timer läuft */
export function useFocusSeconds(): number {
  const s = useFocus();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!s.endsAt) return;
    setNow(Date.now());
    const i = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(i);
  }, [s.endsAt]);
  return Math.ceil(Math.min(focusLeft(s, now), length(s)) / 1000);
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
