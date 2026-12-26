import type { FocusSessionInput } from '@jotion/shared';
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
  /** Geschaffte Minuten je Tag (JJJJ-MM-TT), die noch nicht beim Server sind */
  done: Record<string, number>;
  /** Die Phasen dahinter, mit Uhrzeit; ältere Tagessummen haben keine */
  log?: FocusSessionInput[];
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
  const end = s.endsAt ?? now;
  return {
    ...s,
    phase,
    endsAt: null,
    left: length(s, phase),
    log:
      s.phase === 'work'
        ? [
            ...(s.log ?? []),
            { key: `s:${end}`, day, endedAt: new Date(end).toISOString(), minutes: s.work },
          ]
        : s.log,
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

/**
 * Was der Server noch nicht hat: beendete Phasen und Tagessummen aus der Zeit, als alles nur im
 * Browser lag. Deren Schlüssel enthält das Gerät, denn jedes hat eigene Minuten gezählt.
 */
export function unsentFocus(s: FocusState, device: string): FocusSessionInput[] {
  const log = s.log ?? [];
  const old = Object.entries(s.done).flatMap(([day, minutes]) => {
    const rest = minutes - log.filter((e) => e.day === day).reduce((n, e) => n + e.minutes, 0);
    return rest > 0
      ? [{ key: `d:${device}:${day}`, day, endedAt: null, minutes: Math.min(1440, rest) }]
      : [];
  });
  return [...old, ...log].slice(0, 200);
}

/** Gesendetes entfernen; was inzwischen dazukam (auch in anderen Tabs), bleibt */
export function markFocusSent(s: FocusState, sent: readonly FocusSessionInput[]): FocusState {
  const keys = new Set(sent.map((e) => e.key));
  const log = (s.log ?? []).filter((e) => !keys.has(e.key));
  const done: Record<string, number> = {};
  for (const e of log) done[e.day] = (done[e.day] ?? 0) + e.minutes;
  return { ...s, log, done };
}

function deviceId(): string {
  const key = 'jotion:focus-device';
  const id = window.localStorage.getItem(key) ?? Math.random().toString(36).slice(2, 12);
  window.localStorage.setItem(key, id);
  return id;
}

/** Offene Minuten senden. Schlägt es fehl, bleiben sie für den nächsten Versuch hier. */
export async function syncFocus(
  send: (sessions: FocusSessionInput[]) => Promise<void>,
): Promise<void> {
  try {
    const sent = unsentFocus(parse(window.localStorage.getItem(KEY)), deviceId());
    if (!sent.length) return;
    await send(sent);
    state = parse(window.localStorage.getItem(KEY));
    set(markFocusSent(state, sent));
  } catch {
    /* offline oder ohne Speicher */
  }
}

/* Beginn und Ende einer Fokus-Phase, gemeldet nur in dem Tab, in dem es passiert */
export type FocusPhaseEvent = 'start' | 'end';
const phaseListeners = new Set<(e: FocusPhaseEvent) => void>();
export function onFocusPhase(fn: (e: FocusPhaseEvent) => void): () => void {
  phaseListeners.add(fn);
  return () => void phaseListeners.delete(fn);
}
const emitPhase = (e: FocusPhaseEvent) => {
  for (const l of phaseListeners) l(e);
};
/** Läuft gerade eine Fokus-Phase, auch angehalten? */
export const focusBegun = (s: FocusState) =>
  s.phase === 'work' && (s.endsAt !== null || s.left < length(s));

export const focus = {
  start: () => {
    const s = read();
    set({ endsAt: Date.now() + s.left });
    // Weiter nach einer Unterbrechung ist kein neuer Beginn
    if (s.phase === 'work' && !focusBegun(s)) emitPhase('start');
  },
  pause: () => set({ left: focusLeft(read(), Date.now()), endsAt: null }),
  reset: () => {
    const s = read();
    set({ endsAt: null, phase: 'work', left: s.work * MIN });
    if (focusBegun(s)) emitPhase('end');
  },
  skip: () => {
    const s = read();
    const phase: FocusPhase = s.phase === 'work' ? 'break' : 'work';
    set({ endsAt: null, phase, left: length(s, phase) });
    if (focusBegun(s)) emitPhase('end');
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
    // War Jotion am Ende geschlossen, kommt die Meldung zu spät, um noch etwas auszulösen
    if (s.phase === 'work' && Date.now() - endsAt < 2 * MIN) emitPhase('end');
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
