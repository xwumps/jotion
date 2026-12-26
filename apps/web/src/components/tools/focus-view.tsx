'use client';

import { cn } from '@jotion/ui';
import { Maximize2, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { focus, focusDay, mmss, useFocus, useFocusSeconds } from '@/lib/focus-timer';
import { IconButton } from '../ui/icon-button';
import { Tooltip } from '../ui/tooltip';
import { FocusFull } from './focus-full';
import { FocusSounds } from './focus-sounds';
import { FocusScenes } from './smart-home/focus-scenes';
import { useSmartHome } from './smart-home/use-smart-home';
import { ToolPage } from './tool-page';
import { useFocusDays } from './use-focus-days';

const PRESETS = [
  [25, 5],
  [45, 10],
  [50, 10],
  [90, 20],
] as const;
const R = 130;
const LEN = 2 * Math.PI * R;

/** Fokus-Timer: Arbeits- und Pausenphasen, läuft beim Blättern in Jotion weiter */
export function FocusView({ ws }: { ws: string }) {
  const t = useTranslations('focus');
  const locale = useLocale();
  const s = useFocus();
  const sec = useFocusSeconds();
  const total = (s.phase === 'work' ? s.work : s.rest) * 60;
  const running = !!s.endsAt;
  const server = useFocusDays();
  const home = useSmartHome().data;
  const [full, setFull] = useState(false);

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    const day = focusDay(d);
    // Was hier noch nicht gesendet ist, kommt zu den Minuten aller Geräte dazu
    return { d, min: (server[day] ?? 0) + (s.done[day] ?? 0) };
  });
  const max = Math.max(60, ...week.map((w) => w.min));

  return (
    <ToolPage ws={ws} id="focus">
      <div className="flex flex-col items-center gap-6 pt-4">
        <input
          value={s.task}
          onChange={(e) => focus.setTask(e.target.value)}
          placeholder={t('task')}
          aria-label={t('task')}
          maxLength={120}
          className="w-full max-w-[420px] rounded-md bg-transparent px-2 py-1.5 text-center text-[18px] font-medium outline-none placeholder:font-normal placeholder:text-fg-subtle hover:bg-hover focus:bg-hover"
          data-testid="focus-task"
        />
        <div className="relative size-[280px]">
          <svg viewBox="0 0 280 280" className="size-full -rotate-90" aria-hidden>
            <circle cx="140" cy="140" r={R} fill="none" strokeWidth="8" className="stroke-hover" />
            <circle
              cx="140"
              cy="140"
              r={R}
              fill="none"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={LEN}
              strokeDashoffset={LEN * (1 - sec / total)}
              className={cn(
                'transition-[stroke-dashoffset] duration-500 ease-linear',
                s.phase === 'work' ? 'stroke-accent' : 'stroke-success',
              )}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div
              className="text-[60px] font-semibold tabular-nums leading-none tracking-tight"
              role="timer"
              data-testid="focus-time"
            >
              {mmss(sec)}
            </div>
            <div className="mt-2 text-[14px] text-fg-muted" data-testid="focus-phase">
              {t(s.phase)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Tooltip label={t('reset')}>
            <IconButton className="size-10" aria-label={t('reset')} onClick={focus.reset}>
              <RotateCcw />
            </IconButton>
          </Tooltip>
          <button
            type="button"
            onClick={running ? focus.pause : focus.start}
            className="flex h-11 min-w-[132px] items-center justify-center gap-2 rounded-full bg-accent px-6 text-[15px] font-medium text-white hover:bg-accent-hover"
            data-testid="focus-toggle"
          >
            {running ? <Pause className="size-4" /> : <Play className="size-4" />}
            {t(running ? 'pause' : 'start')}
          </button>
          <Tooltip label={t('skip')}>
            <IconButton className="size-10" aria-label={t('skip')} onClick={focus.skip}>
              <SkipForward />
            </IconButton>
          </Tooltip>
        </div>
        <div
          className="flex flex-wrap justify-center gap-1.5"
          role="group"
          aria-label={t('lengths')}
        >
          {PRESETS.map(([w, r]) => (
            <button
              key={w}
              type="button"
              disabled={running}
              aria-pressed={s.work === w && s.rest === r}
              onClick={() => focus.setLengths(w, r)}
              className={cn(
                'rounded-full border px-3 py-1 text-[13px] tabular-nums disabled:opacity-50',
                s.work === w && s.rest === r
                  ? 'border-accent text-accent'
                  : 'border-border text-fg-muted hover:bg-hover',
              )}
              data-testid={`focus-preset-${w}`}
            >
              {w} / {r}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setFull(true)}
          className="inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] text-fg-muted hover:bg-hover hover:text-fg"
          data-testid="focus-full-open"
        >
          <Maximize2 className="size-4" />
          {t('full')}
        </button>
        <FocusSounds className="w-full max-w-[420px]" />
        <FocusFull open={full} onClose={() => setFull(false)} />
        <section className="mt-4 w-full max-w-[420px]">
          <div className="flex items-baseline justify-between text-[13px]">
            <h2 className="font-medium text-fg-muted">{t('week')}</h2>
            <span className="text-fg-subtle" data-testid="focus-today">
              {t('today', { count: week[6]!.min })}
            </span>
          </div>
          <div className="mt-3 flex h-24 items-end gap-2">
            {week.map(({ d, min }, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div
                  className={cn('w-full rounded-t', min ? 'bg-accent/70' : 'bg-hover')}
                  style={{ height: min ? `${(min / max) * 100}%` : 3 }}
                  title={t('minutes', { count: min })}
                />
                <span className="text-[11px] text-fg-subtle">
                  {d.toLocaleDateString(locale, { weekday: 'short' })}
                </span>
              </div>
            ))}
          </div>
        </section>
        <div className="w-full max-w-[420px]">
          <FocusScenes home={home} />
        </div>
      </div>
    </ToolPage>
  );
}
