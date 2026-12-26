'use client';

import { cn } from '@jotion/ui';
import { Pause, Timer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { useFollowFocus } from '@/lib/ambient';
import { focus, mmss, useFocus, useFocusSeconds } from '@/lib/focus-timer';
import { toolHref } from '@/lib/tools';
import { useSmartFocus } from './smart-home/use-smart-home';
import { useFocusSync } from './use-focus-days';

/** Kurzer Zweiklang, damit das Ende auch in einem anderen Tab auffällt */
function chime() {
  try {
    const ctx = new AudioContext();
    for (const [i, freq] of [660, 880].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + i * 0.22;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.2, at + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.5);
    }
    setTimeout(() => void ctx.close(), 1500);
  } catch {
    /* ohne Ton bleibt der Hinweis */
  }
}

/** Läuft im Hintergrund mit: meldet das Ende einer Phase und zeigt unterwegs die Restzeit */
export function FocusPill({ ws }: { ws: string }) {
  const t = useTranslations('focus');
  const pathname = usePathname();
  const s = useFocus();
  const sec = useFocusSeconds();
  const { endsAt, phase } = s;
  useFocusSync(s);
  useSmartFocus();
  useFollowFocus(!!endsAt && phase === 'work');

  useEffect(() => {
    if (!endsAt) return;
    const id = setTimeout(
      () => {
        if (!focus.finish(endsAt)) return;
        const text = t(phase === 'work' ? 'workDone' : 'breakDone');
        chime();
        toast.success(text, { duration: 15_000 });
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification('Jotion', { body: text });
          } catch {
            /* Android erlaubt das nur im Service Worker */
          }
        }
      },
      Math.max(0, endsAt - Date.now()),
    );
    return () => clearTimeout(id);
  }, [endsAt, phase, t]);

  if (!endsAt || pathname === toolHref(ws, 'focus')) return null;
  return (
    <div
      className="fixed bottom-[calc(16px+var(--jt-tabbar,0px)+env(safe-area-inset-bottom))] right-4 z-20 flex items-center rounded-full border border-border bg-bg-elevated text-[13px] shadow-popover print:hidden"
      data-testid="focus-pill"
    >
      <Link
        href={toolHref(ws, 'focus')}
        className="flex h-9 items-center gap-1.5 rounded-l-full pl-3 pr-1.5 tabular-nums hover:bg-hover"
        aria-label={t('open')}
      >
        <Timer className={cn('size-4', phase === 'work' ? 'text-accent' : 'text-success')} />
        {mmss(sec)}
      </Link>
      <button
        type="button"
        onClick={focus.pause}
        aria-label={t('pause')}
        className="flex h-9 items-center rounded-r-full pl-1.5 pr-3 text-fg-muted hover:bg-hover"
      >
        <Pause className="size-3.5" />
      </button>
    </div>
  );
}
