'use client';

import { useLocale } from 'next-intl';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

/** Strg bzw. ⌘ gedrückt (je nach System). */
export const isMod = (e: KeyboardEvent | React.KeyboardEvent) => e.metaKey || e.ctrlKey;

/** Fokus liegt in einem Eingabefeld oder im Editor: dort gehören Tasten dem Text. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}

/**
 * Anzeige eines Kürzels: „Mod“ wird zu „Strg“/„Ctrl“ bzw. „⌘“ auf dem Mac,
 * „Shift“ zu „⇧“ und „Alt“ zu „⌥“ auf dem Mac.
 */
export function useKbd(): (keys: string) => string {
  const locale = useLocale();
  const mac = useSyncExternalStore(subscribe, isMacPlatform, () => false);
  return (keys) =>
    keys
      .split('+')
      .map((k) => {
        if (k === 'Mod') return mac ? '⌘' : locale === 'de' ? 'Strg' : 'Ctrl';
        if (k === 'Ctrl') return locale === 'de' ? 'Strg' : 'Ctrl';
        if (k === 'Shift') return mac ? '⇧' : 'Shift';
        if (k === 'Alt') return mac ? '⌥' : 'Alt';
        if (k === 'Del') return locale === 'de' ? 'Entf' : 'Del';
        if (k === 'Space') return locale === 'de' ? 'Leertaste' : 'Space';
        return k;
      })
      .join(mac ? '' : '+');
}
