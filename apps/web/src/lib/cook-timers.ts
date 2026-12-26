'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Küchenwecker: mehrere gleichzeitig, laufen weiter, wenn man den Kochmodus oder die Seite
 * verlässt, und überstehen ein Neuladen. Es zählt die Endzeit, nicht das Ticken, deshalb stimmt
 * die Zeit auch nach dem Aufwachen des Geräts.
 */
export interface CookTimer {
  id: string;
  label: string;
  /** Rezept, zu dem der Schritt gehört */
  recipeId: string;
  step: number;
  total: number;
  /** Ende in Millisekunden; null, solange angehalten */
  endsAt: number | null;
  /** Rest in Sekunden, während angehalten */
  left: number;
}

const KEY = 'jotion:cook-timers';
/** Danach ist es kein Wecker mehr, sondern ein Rest vom Vortag */
const STALE_MS = 6 * 3_600_000;
/** So lange klingelt es höchstens */
const RING_MS = 90_000;

const EMPTY: CookTimer[] = [];
let timers: CookTimer[] | null = null;
let tick: ReturnType<typeof setInterval> | null = null;
let audio: AudioContext | null = null;
let lastRing = 0;
const listeners = new Set<() => void>();

const read = (): CookTimer[] => {
  if (timers) return timers;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '[]') as CookTimer[];
    timers = saved.filter((t) => t.id && (!t.endsAt || t.endsAt > Date.now() - STALE_MS));
  } catch {
    timers = EMPTY;
  }
  if (timers.length) run();
  return timers;
};

function write(next: CookTimer[]) {
  timers = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ohne Speicher gilt es bis zum Neuladen */
  }
  run();
  for (const l of listeners) l();
}

export const secondsLeft = (t: CookTimer, now = Date.now()) =>
  t.endsAt === null ? t.left : Math.max(0, Math.ceil((t.endsAt - now) / 1000));
export const isRinging = (t: CookTimer, now = Date.now()) => t.endsAt !== null && t.endsAt <= now;

/** Drei kurze Töne. Der Tonkanal entsteht beim Antippen, sonst bleibt das iPhone stumm */
function ring() {
  if (!audio) return;
  void audio.resume().catch(() => undefined);
  for (let i = 0; i < 3; i++) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const at = audio.currentTime + i * 0.28;
    osc.type = 'triangle';
    osc.frequency.value = i === 2 ? 1175 : 880;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.26);
  }
  navigator.vibrate?.([200, 100, 200]);
}

function openAudio() {
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => undefined);
  } catch {
    /* ohne Ton bleibt die Anzeige */
  }
}

function run() {
  const active = timers?.some((t) => t.endsAt !== null);
  if (!active && tick) {
    clearInterval(tick);
    tick = null;
  }
  if (!active || tick) return;
  tick = setInterval(() => {
    const now = Date.now();
    const loud = timers?.some((t) => isRinging(t, now) && now - t.endsAt! < RING_MS);
    if (loud && now - lastRing >= 2000) {
      lastRing = now;
      ring();
    }
    for (const l of listeners) l();
  }, 250);
}

const change = (id: string, fn: (t: CookTimer) => CookTimer) =>
  write(read().map((t) => (t.id === id ? fn(t) : t)));

export const cookTimers = {
  start(t: Pick<CookTimer, 'label' | 'recipeId' | 'step' | 'total'>) {
    openAudio();
    write([
      ...read(),
      { ...t, id: crypto.randomUUID(), endsAt: Date.now() + t.total * 1000, left: t.total },
    ]);
  },
  toggle(id: string) {
    openAudio();
    change(id, (t) =>
      t.endsAt === null
        ? { ...t, endsAt: Date.now() + t.left * 1000 }
        : { ...t, left: secondsLeft(t), endsAt: null },
    );
  },
  addMinute(id: string) {
    openAudio();
    change(id, (t) =>
      t.endsAt === null
        ? { ...t, left: t.left + 60, total: t.total + 60 }
        : { ...t, endsAt: Math.max(t.endsAt, Date.now()) + 60_000, total: t.total + 60 },
    );
  },
  remove(id: string) {
    write(read().filter((t) => t.id !== id));
  },
};

/** Alle Wecker; zeichnet neu, solange einer läuft */
export function useCookTimers(): CookTimer[] {
  const [, redraw] = useState(0);
  useEffect(() => {
    const l = () => redraw((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
}

/** 4:05 oder 1:20:00 */
export function clockText(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h ? `${h}:${pad(m)}` : m}:${pad(seconds % 60)}`;
}
