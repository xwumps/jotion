'use client';

import type { PageScope } from '@jotion/shared';
import { useSyncExternalStore } from 'react';

/** Wohin die neue Seite kommt: in einen Bereich der Seitenleiste oder unter eine Seite. */
export type NewPageTarget = { scope?: PageScope; parentId?: string; parentTitle?: string };

type State = { open: false } | ({ open: true } & NewPageTarget);

let state: State = { open: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Öffnet den Dialog „Neue Seite“ (von überall, z. B. aus der Seitenleiste). */
export function openNewPage(target: NewPageTarget = {}): void {
  state = { open: true, ...target };
  emit();
}

export function closeNewPage(): void {
  state = { open: false };
  emit();
}

export function useNewPage(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}
