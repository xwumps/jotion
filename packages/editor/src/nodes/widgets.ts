import { mergeAttributes, Node, type Attribute } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { CONTENT_COLOR_NAMES, type ContentColorName } from '../constants';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    widgets: {
      insertCountdown: () => ReturnType;
      insertProgress: () => ReturnType;
    };
  }
}

// Attribute kommen aus dem Yjs-Dokument und damit von jedem Client: beim Lesen immer prüfen

export const contentColor = (v: unknown): ContentColorName =>
  (CONTENT_COLOR_NAMES as readonly unknown[]).includes(v) ? (v as ContentColorName) : 'default';
/** Gültiger Tag "JJJJ-MM-TT", sonst null */
export function isoDay(v: unknown): string | null {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === v ? v : null;
}
/** Gültige Uhrzeit "HH:MM", sonst null */
export const isoTime = (v: unknown): string | null =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null;
export const percent = (v: unknown): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
};

const data = (name: string, fallback: unknown, read: (v: string | null) => unknown): Attribute =>
  ({
    default: fallback,
    parseHTML: (el: HTMLElement) => read(el.getAttribute(`data-${name}`)),
    renderHTML: (a: Record<string, unknown>) =>
      a[name] === null || a[name] === undefined || a[name] === ''
        ? {}
        : { [`data-${name}`]: String(a[name]) },
  }) as Attribute;

// ------------------------------------------------------------------ Countdown

export interface CountdownState {
  /** open: noch kein Datum; today: Tag bzw. Zeitpunkt ist erreicht */
  phase: 'open' | 'future' | 'today' | 'past';
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** Tage seit 1970 eines Kalendertags, unabhängig von Sommerzeit */
const dayNumber = (y: number, m: number, d: number) => Date.UTC(y, m, d) / 86_400_000;

/**
 * Verbleibende Zeit in der Zeitzone des Betrachters. Ohne Uhrzeit zählen Kalendertage, mit Uhrzeit
 * die genaue Dauer; nach Ablauf gilt der restliche Tag als "heute".
 */
export function countdown(date: unknown, time: unknown, now: Date): CountdownState {
  const day = isoDay(date);
  const none = { days: 0, hours: 0, minutes: 0, seconds: 0 };
  if (!day) return { phase: 'open', ...none };
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const diff = dayNumber(y, m - 1, d) - dayNumber(now.getFullYear(), now.getMonth(), now.getDate());
  if (diff < 0) return { phase: 'past', ...none, days: -diff };
  const clock = isoTime(time);
  if (!clock) return { phase: diff ? 'future' : 'today', ...none, days: diff };
  const [h, min] = clock.split(':').map(Number) as [number, number];
  const left = Math.ceil((new Date(y, m - 1, d, h, min).getTime() - now.getTime()) / 1000);
  if (left <= 0) return { phase: 'today', ...none };
  return {
    phase: 'future',
    days: Math.floor(left / 86_400),
    hours: Math.floor(left / 3600) % 24,
    minutes: Math.floor(left / 60) % 60,
    seconds: left % 60,
  };
}

/** Countdown: Titel, Datum, wahlweise Uhrzeit und Farbe. Die Zahl rechnet die Web-App. */
export const Countdown = Node.create({
  name: 'countdown',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      title: data('title', '', (v) => v ?? ''),
      date: data('date', null, isoDay),
      time: data('time', null, isoTime),
      color: data('color', 'default', contentColor),
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="countdown"]' }];
  },
  // Text für andere Programme und den Seitenverlauf; beim Einfügen zählen nur die Attribute
  renderHTML({ HTMLAttributes, node }) {
    const { title, date, time } = node.attrs;
    const text = [title, [date, time].filter(Boolean).join(' ')].filter(Boolean).join(': ');
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'countdown' }), text];
  },
  addCommands() {
    return {
      insertCountdown:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: 'countdown' }),
    };
  },
});

// ------------------------------------------------------------------ Fortschritt

export interface TaskCount {
  done: number;
  total: number;
}

/** Alle To-dos eines Dokuments, auch verschachtelte */
export function countTasks(doc: PMNode): TaskCount {
  const out = { done: 0, total: 0 };
  doc.descendants((n) => {
    if (n.type.name === 'taskItem') {
      out.total++;
      if (n.attrs.checked) out.done++;
    }
    return !n.isTextblock;
  });
  return out;
}

export const taskPercent = (c: TaskCount): number =>
  c.total ? Math.round((c.done / c.total) * 100) : 0;

/** Fortschritt als Balken oder Ring, von Hand (value) oder aus den To-dos der Seite (mode "tasks") */
export const Progress = Node.create({
  name: 'progress',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      title: data('title', '', (v) => v ?? ''),
      value: data('value', 0, percent),
      mode: data('mode', 'manual', (v) => (v === 'tasks' ? 'tasks' : 'manual')),
      shape: data('shape', 'bar', (v) => (v === 'ring' ? 'ring' : 'bar')),
      color: data('color', 'default', contentColor),
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="progress"]' }];
  },
  renderHTML({ HTMLAttributes, node }) {
    const { title, value, mode } = node.attrs;
    const text = [title, mode === 'tasks' ? '' : `${percent(value)} %`].filter(Boolean).join(': ');
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'progress' }), text];
  },
  addCommands() {
    return {
      insertProgress:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: 'progress' }),
    };
  },
});
