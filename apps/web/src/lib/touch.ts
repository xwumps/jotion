'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';

const TOUCH_QUERY = '(hover: none)';

/** 1.2: true auf Geräten ohne Maus (Handy, Tablet); dort gibt es kein Drüberfahren. */
export function useIsTouch(): boolean {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(TOUCH_QUERY);
    const update = () => setTouch(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return touch;
}

/**
 * 1.3.9: true auf schmalen Bildschirmen (Handy hochkant). Dort kleben z. B. keine Spalten fest,
 * damit beim seitlichen Wischen nicht nur der Name stehen bleibt.
 */
export function useIsNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return narrow;
}

export const LONG_PRESS_MS = 500;

/**
 * 1.2: Langes Drücken mit dem Finger (ca. 500 ms ohne Bewegung) löst `onLongPress` aus, z. B. um
 * dasselbe Menü wie "…" zu öffnen. Der anschließende Klick wird verschluckt, damit kurzes Antippen
 * weiter öffnet und langes Drücken nicht zusätzlich navigiert. Maus und Stift bleiben unberührt.
 */
export function useLongPress(onLongPress: () => void, { ms = LONG_PRESS_MS, tolerance = 10 } = {}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  return {
    onPointerDown: (e: PointerEvent) => {
      fired.current = false;
      if (e.pointerType !== 'touch') return;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        fired.current = true;
        timer.current = null;
        navigator.vibrate?.(10);
        onLongPress();
      }, ms);
    },
    onPointerMove: (e: PointerEvent) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > tolerance) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: { preventDefault: () => void }) => {
      // Systemmenü (Link öffnen, Bild sichern) beim langen Drücken unterdrücken
      if (start.current || fired.current) e.preventDefault();
    },
    onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/** Felder, in denen man tippt: Dort darf ein Antippen den Fokus (und die Tastatur) bekommen */
export const TEXT_ENTRY =
  'textarea, select, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"]):not([type="color"])';

/** true auf Touch-Geräten (Handy, Tablet), für Entscheidungen außerhalb von Hooks. */
export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.(TOUCH_QUERY).matches === true;
}

/**
 * Für den automatischen Fokus von Suchfeldern in Menüs und Popups: am Computer ja, auf
 * Touch-Geräten nein, denn dort öffnet ein Fokus sofort die Bildschirmtastatur. Das Feld bekommt
 * den Fokus dann erst beim Antippen.
 */
export function autoFocusSearch(): boolean {
  return !isTouchDevice();
}
