'use client';

import { useEffect } from 'react';

/** Mindestdauer, die der gedrückte Zustand auf Touch-Geräten sichtbar bleibt. */
const MIN_TAP_MS = 120;

const INTERACTIVE =
  'button, a, label, summary, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="tab"], .jt-side-item, .jt-pill, .jt-card';

/**
 * Klick-Feedback auf Touch-Geräten wie in der Notion-App.
 * Safari zeigt :active nur, wenn ein touchstart-Listener existiert, und kurze Taps sind
 * kürzer als ein Frame. Deshalb markiert dieser Hook das getippte Element mit .jt-tapped,
 * bis der Finger losgelassen ist und mindestens MIN_TAP_MS vergangen sind.
 */
export function usePressedFeedback(): void {
  useEffect(() => {
    const noop = () => undefined;
    document.addEventListener('touchstart', noop, { passive: true });

    let current: { el: Element; since: number } | null = null;
    let timer: number | undefined;

    const release = () => {
      if (!current) return;
      const { el, since } = current;
      current = null;
      const rest = Math.max(0, MIN_TAP_MS - (performance.now() - since));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => el.classList.remove('jt-tapped'), rest);
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      const el = (e.target as Element | null)?.closest?.(INTERACTIVE);
      if (!el || el.matches(':disabled, [aria-disabled="true"], [data-disabled]')) return;
      // 1.3.11: Nicht im Editor-Text (z. B. Kästchen eines To-dos, Links). Der Editor sieht die
      // geänderte Klasse als Änderung am Dokument und zeichnet den Block neu, mitten im Tipp.
      // iOS verliert dann das Ziel und der Tipp geht ins Leere. Eigene Bausteine im Editor
      // (Datenbanken, Knöpfe) sind davon nicht betroffen und behalten die Rückmeldung.
      if (el.closest('.ProseMirror') && !isOwnNodeView(el)) return;
      if (current && current.el !== el) current.el.classList.remove('jt-tapped');
      window.clearTimeout(timer);
      el.classList.add('jt-tapped');
      current = { el, since: performance.now() };
    };

    document.addEventListener('pointerdown', down, { passive: true });
    document.addEventListener('pointerup', release, { passive: true });
    document.addEventListener('pointercancel', release, { passive: true });
    // Beim Scrollen mit dem Finger ist es kein Tipp: Markierung sofort entfernen
    const scroll = () => {
      if (!current) return;
      current.el.classList.remove('jt-tapped');
      current = null;
    };
    document.addEventListener('scroll', scroll, { passive: true, capture: true });

    return () => {
      document.removeEventListener('touchstart', noop);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', release);
      document.removeEventListener('pointercancel', release);
      document.removeEventListener('scroll', scroll, { capture: true });
      window.clearTimeout(timer);
    };
  }, []);
}

/** Liegt das Element in einem React-Baustein des Editors, aber nicht in dessen Text? */
function isOwnNodeView(el: Element): boolean {
  const wrapper = el.closest('[data-node-view-wrapper]');
  if (!wrapper) return false;
  const content = el.closest('[data-node-view-content]');
  return !content || !wrapper.contains(content);
}
