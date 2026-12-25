'use client';

import { useSyncExternalStore } from 'react';

export interface CaptureDraft {
  text?: string;
  /** Kommt in die Seite der Aufgabe, z. B. ein geteilter Link */
  note?: string;
  /** Tag für Aufgaben ohne eigene Angabe */
  day?: string;
}

let state: CaptureDraft | null = null;
const listeners = new Set<() => void>();
const set = (next: CaptureDraft | null) => {
  state = next;
  listeners.forEach((l) => l());
};

/** Öffnet die Schnellerfassung (von überall); ist sie schon offen, bleibt der Text stehen */
export const openQuickCapture = (draft: CaptureDraft = {}) => {
  if (!state) set(draft);
};
export const closeQuickCapture = () => set(null);

export const useQuickCapture = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => null,
  );

/**
 * Geteiltes aus einer anderen App: eine Zeile wird die Aufgabe, Link und längerer Text kommen in
 * die Seite. Android legt Links meist in "text" statt in "url".
 */
export function sharedDraft(shared: {
  title?: string | null;
  text?: string | null;
  url?: string | null;
}): CaptureDraft {
  const text = shared.text?.trim() ?? '';
  const link = shared.url?.trim() || (/https?:\/\/\S+/.exec(text)?.[0] ?? '');
  const lines = text
    .replace(link, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const title = shared.title?.trim() || lines[0]?.slice(0, 200) || link;
  const rest = lines.filter((l) => l !== title);
  const note = [link !== title ? link : '', ...rest].filter(Boolean).join('\n');
  return { text: title.replace(/\s+/g, ' '), ...(note ? { note } : {}) };
}
