'use client';

import * as D from '@radix-ui/react-dialog';
import { Minimize2, Pause, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef } from 'react';
import { bannerFor, useAppearance } from '@/lib/appearance';
import { focus, mmss, useFocus, useFocusSeconds } from '@/lib/focus-timer';
import { SoundButton } from './focus-sounds';

const round =
  'flex size-12 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md hover:bg-white/25';

/** Nur Uhr und Aufgabe auf dem Banner der Startseite; der Bildschirm bleibt dabei an */
export function FocusFull({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>{open && <Full onClose={onClose} />}</D.Portal>
    </D.Root>
  );
}

function Full({ onClose }: { onClose: () => void }) {
  const t = useTranslations('focus');
  const s = useFocus();
  const sec = useFocusSeconds();
  const running = !!s.endsAt;
  const total = (s.phase === 'work' ? s.work : s.rest) * 60;
  const chosen = bannerFor(useAppearance().banner, new Date().getHours());
  const close = useRef(onClose);
  useEffect(() => void (close.current = onClose), [onClose]);

  // Echtes Vollbild, wo der Browser es kann (iPhone nicht); Verlassen schließt die Ansicht
  const enter = useCallback((el: HTMLDivElement | null) => {
    if (!el || !document.fullscreenEnabled) return;
    void document.documentElement.requestFullscreen().catch(() => undefined);
    const left = () => {
      if (!document.fullscreenElement) close.current();
    };
    document.addEventListener('fullscreenchange', left);
    return () => {
      document.removeEventListener('fullscreenchange', left);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (!running || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (done) void l.release();
          else lock = l;
        },
        () => undefined,
      );
    };
    hold();
    // Nach einem Wechsel des Tabs gibt der Browser die Sperre von selbst frei
    document.addEventListener('visibilitychange', hold);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, [running]);

  return (
    <D.Content
      ref={enter}
      // Erst danach positionieren: .jt-banner setzt selbst position
      className="jt-banner outline-none"
      style={{ position: 'fixed', inset: 0, zIndex: 60 }}
      data-banner={chosen === 'none' ? 'night' : chosen}
      data-testid="focus-full"
    >
      <div className="jt-banner-shade" />
      <D.Title className="sr-only">{t('full')}</D.Title>
      <D.Description className="sr-only">{t(s.phase)}</D.Description>
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-[15px] font-medium text-white/85">{t(s.phase)}</p>
        <div
          className="text-[clamp(84px,24vw,240px)] font-bold leading-none tracking-[-0.04em] tabular-nums"
          role="timer"
          data-testid="focus-full-time"
        >
          {mmss(sec)}
        </div>
        {s.task && <p className="max-w-[80vw] truncate text-[20px] text-white/90">{s.task}</p>}
        <div className="mt-3 h-1.5 w-[min(420px,70vw)] overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-white transition-[width] duration-500 ease-linear"
            style={{ width: `${(1 - sec / total) * 100}%` }}
          />
        </div>
        <div className="mt-6 flex items-center gap-3">
          <SoundButton className={round} />
          <button
            type="button"
            onClick={running ? focus.pause : focus.start}
            aria-label={t(running ? 'pause' : 'start')}
            className="flex size-16 items-center justify-center rounded-full bg-white text-black hover:bg-white/90"
            data-testid="focus-full-toggle"
          >
            {running ? (
              <Pause className="size-6 fill-current" />
            ) : (
              <Play className="size-6 translate-x-0.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('exit')}
            className={round}
            data-testid="focus-full-close"
          >
            <Minimize2 className="size-[18px]" />
          </button>
        </div>
      </div>
    </D.Content>
  );
}
