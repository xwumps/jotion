'use client';

import { useEffect, useState } from 'react';

/** Hält den Bildschirm an, solange die Ansicht offen ist. false: Der Browser kann es nicht */
export function useWakeLock(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (gone) return void next.release();
        lock = next;
        setHeld(true);
        next.addEventListener('release', () => setHeld(false));
      } catch {
        /* z. B. im Energiesparmodus */
      }
    };
    void request();
    // Beim Wechsel in eine andere App gibt der Browser die Sperre frei
    const onVisible = () => void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, []);
  return held;
}

/** Vollbild, wo es geht; sonst füllt die Ansicht nur das Fenster */
export function useFullscreen() {
  useEffect(() => {
    const el = document.documentElement;
    if (!document.fullscreenElement) void el.requestFullscreen?.().catch(() => undefined);
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
}
