'use client';

import * as D from '@radix-ui/react-dialog';
import {
  formatQuantity,
  headingText,
  ingredientName,
  isHeading,
  parseIngredient,
  splitTimes,
  type RecipeDetailDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  List,
  Pause,
  Play,
  Star,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  clockText,
  cookTimers,
  isRinging,
  secondsLeft,
  useCookTimers,
  type CookTimer,
} from '@/lib/cook-timers';
import { stepIngredients } from '@/lib/recipes';
import { localDay } from '../use-habits';
import type { useRecipeActions } from './use-recipes';

/** Wer kurz hinausgeht, macht beim selben Schritt weiter */
const lastStep = new Map<string, number>();

/** Hält den Bildschirm an, solange der Kochmodus offen ist. false: Der Browser kann es nicht */
function useWakeLock(): boolean {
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

/** Vollbild, wo es geht; sonst füllt der Kochmodus nur das Fenster */
function useFullscreen() {
  useEffect(() => {
    const el = document.documentElement;
    if (!document.fullscreenElement) void el.requestFullscreen?.().catch(() => undefined);
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
}

/** Schritt mit antippbaren Zeiten */
export function StepText({
  text,
  recipeId,
  step,
}: {
  text: string;
  recipeId: string;
  /** Nummer des Schritts ab 1, steht am Wecker */
  step: number;
}) {
  const t = useTranslations('recipes');
  const pieces = useMemo(() => splitTimes(text), [text]);
  return pieces.map((p, i) =>
    p.seconds ? (
      <button
        key={i}
        type="button"
        onClick={() =>
          cookTimers.start({ label: labelFor(text), recipeId, step, total: p.seconds! })
        }
        aria-label={t('timerStart', { time: p.s })}
        className="mx-[0.05em] inline-flex items-center gap-[0.25em] rounded-[0.4em] bg-[color-mix(in_srgb,var(--c-orange)_18%,transparent)] px-[0.4em] py-[0.05em] font-semibold text-[color-mix(in_srgb,var(--c-orange)_78%,var(--fg))] transition hover:bg-[color-mix(in_srgb,var(--c-orange)_30%,transparent)] active:scale-95"
        data-testid="step-timer"
      >
        <Timer className="size-[0.85em] shrink-0" aria-hidden />
        {p.s}
      </button>
    ) : (
      <span key={i}>{p.s}</span>
    ),
  );
}
const labelFor = (text: string) => {
  const words = text.split(' ').slice(0, 5).join(' ');
  return words.length < text.length ? `${words} …` : words;
};

export function TimerChip({ timer, large }: { timer: CookTimer; large?: boolean }) {
  const t = useTranslations('recipes');
  const left = secondsLeft(timer);
  const ringing = isRinging(timer);
  const button =
    'flex shrink-0 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10';
  return (
    <div
      role="timer"
      className={cn(
        'relative flex shrink-0 items-center gap-1 overflow-hidden rounded-2xl border pl-3.5 pr-1.5',
        large ? 'h-16' : 'h-12',
        ringing
          ? 'border-transparent bg-[var(--c-orange)] text-white motion-safe:animate-pulse'
          : 'border-border bg-bg-elevated',
      )}
      data-testid="cook-timer"
      data-ringing={ringing}
    >
      {!ringing && (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--c-orange)_16%,transparent)] transition-[width] duration-300"
          style={{ width: `${(1 - left / timer.total) * 100}%` }}
        />
      )}
      <div className="relative mr-1 min-w-0">
        <p
          className={cn(
            'font-semibold leading-tight tabular-nums',
            large ? 'text-[22px]' : 'text-[16px]',
          )}
        >
          {ringing ? (
            <span className="flex items-center gap-1.5">
              <BellRing className="size-4" aria-hidden />
              {t('timerDone')}
            </span>
          ) : (
            clockText(left)
          )}
        </p>
        <p className={cn('max-w-[150px] truncate text-[12px]', !ringing && 'text-fg-muted')}>
          {t('step', { step: timer.step })} · {timer.label}
        </p>
      </div>
      <button
        type="button"
        onClick={() => cookTimers.addMinute(timer.id)}
        className={cn(button, 'relative h-10 px-2 text-[13px] font-medium')}
        aria-label={t('timerMinute')}
      >
        +1
      </button>
      {!ringing && (
        <button
          type="button"
          onClick={() => cookTimers.toggle(timer.id)}
          className={cn(button, 'relative size-10 [&_svg]:size-4')}
          aria-label={t(timer.endsAt === null ? 'timerResume' : 'timerPause')}
          data-testid="cook-timer-toggle"
        >
          {timer.endsAt === null ? <Play /> : <Pause />}
        </button>
      )}
      <button
        type="button"
        onClick={() => cookTimers.remove(timer.id)}
        className={cn(button, 'relative size-10 [&_svg]:size-4')}
        aria-label={t('timerStop')}
        data-testid="cook-timer-stop"
      >
        <X />
      </button>
    </div>
  );
}

export function CookMode({
  recipe,
  factor,
  servingsText,
  actions,
  onClose,
}: {
  recipe: RecipeDetailDto;
  factor: number;
  servingsText: string | null;
  actions: ReturnType<typeof useRecipeActions>;
  onClose: () => void;
}) {
  const t = useTranslations('recipes');
  const locale = useLocale();
  const awake = useWakeLock();
  useFullscreen();
  const timers = useCookTimers();
  const [list, setList] = useState(false);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const steps = useMemo(() => {
    let title: string | null = null;
    const out: { text: string; title: string | null }[] = [];
    for (const line of recipe.steps)
      if (isHeading(line)) title = headingText(line);
      else out.push({ text: line, title });
    return out;
  }, [recipe.steps]);
  const [at, setAt] = useState(() => Math.min(lastStep.get(recipe.id) ?? 0, steps.length - 1));
  /** Nach dem letzten Schritt kommt der Abschluss */
  const finished = at >= steps.length;
  const go = (n: number) => {
    const next = Math.max(0, Math.min(steps.length, n));
    setAt(next);
    lastStep.set(recipe.id, next >= steps.length ? 0 : next);
  };

  const touch = useRef<{ x: number; y: number } | null>(null);
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('button') && (e.key === ' ' || e.key === 'Enter')) return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) go(at + 1);
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(at - 1);
    else if (e.key === 'Home') go(0);
    else return;
    e.preventDefault();
  };

  const step = steps[at];
  const needed = step ? stepIngredients(step.text, recipe.ingredients) : [];
  const quantity = (line: string) => {
    const i = parseIngredient(line);
    return { amount: formatQuantity(i, locale, factor), name: ingredientName(i, factor) };
  };
  const day = localDay();
  const nav =
    'flex h-14 items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold transition active:scale-[0.98] disabled:opacity-30 [&_svg]:size-5';

  return (
    <D.Root open onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Content
          className="fixed inset-0 z-50 flex flex-col bg-bg text-fg outline-none"
          onKeyDown={onKey}
          onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => {
            // Leertaste und Pfeile sollen blättern, nicht den ersten Knopf drücken
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          data-testid="cook-mode"
        >
          <header className="flex shrink-0 items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-hover"
              aria-label={t('cookClose')}
              data-testid="cook-close"
            >
              <X className="size-5" />
            </button>
            <div className="min-w-0 flex-1">
              <D.Title className="truncate text-[15px] font-semibold">{recipe.title}</D.Title>
              <D.Description className="flex items-center gap-1.5 text-[13px] text-fg-muted">
                <span data-testid="cook-position">
                  {finished
                    ? t('cookFinished')
                    : t('stepOf', { step: at + 1, total: steps.length })}
                </span>
                {awake && (
                  <span className="flex items-center gap-1 max-sm:hidden">
                    <Sun className="size-3.5" aria-hidden />
                    {t('awake')}
                  </span>
                )}
              </D.Description>
            </div>
            <button
              type="button"
              aria-pressed={list}
              onClick={() => setList(!list)}
              className={cn(
                'flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[14px] font-medium',
                list ? 'bg-active' : 'hover:bg-hover',
              )}
              data-testid="cook-ingredients"
            >
              <List className="size-5" />
              <span className="max-sm:sr-only">{t('ingredients')}</span>
            </button>
          </header>
          <div className="mx-4 mt-3 flex shrink-0 gap-1 sm:mx-8" aria-hidden>
            {steps.map((_, i) => (
              <button
                key={i}
                type="button"
                tabIndex={-1}
                onClick={() => go(i)}
                className="h-4 flex-1 py-1.5"
              >
                <span
                  className={cn(
                    'block h-full rounded-full transition-colors',
                    i <= at ? 'bg-[var(--c-orange)]' : 'bg-active',
                  )}
                />
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1">
            <div
              className="flex min-w-0 flex-1 flex-col overflow-y-auto px-5 py-6 sm:px-12"
              onTouchStart={(e) => {
                const p = e.touches[0]!;
                touch.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
              }}
              onTouchEnd={(e) => {
                const from = touch.current;
                const p = e.changedTouches[0]!;
                touch.current = null;
                if (!from) return;
                const dx = p.clientX - from.x;
                if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(p.clientY - from.y) * 1.5) return;
                go(at + (dx < 0 ? 1 : -1));
              }}
            >
              {step ? (
                <div
                  key={at}
                  className="jt-cook-step m-auto w-full max-w-[900px]"
                  aria-live="polite"
                >
                  {step.title && (
                    <p className="mb-3 text-[17px] font-semibold text-[var(--c-orange)]">
                      {step.title}
                    </p>
                  )}
                  <p
                    className={cn(
                      'text-pretty font-medium leading-[1.4] [overflow-wrap:anywhere]',
                      step.text.length > 320
                        ? 'text-[clamp(20px,2.6vw,30px)]'
                        : 'text-[clamp(24px,3.6vw,42px)]',
                    )}
                    data-testid="cook-step"
                  >
                    <StepText text={step.text} recipeId={recipe.id} step={at + 1} />
                  </p>
                  {needed.length > 0 && (
                    <ul className="mt-8 flex flex-wrap gap-2" data-testid="cook-needed">
                      {needed.map((line) => {
                        const q = quantity(line);
                        return (
                          <li
                            key={line}
                            className="rounded-full bg-active px-4 py-2 text-[clamp(15px,1.6vw,19px)]"
                          >
                            {q.amount && <b className="tabular-nums">{q.amount} </b>}
                            {q.name}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="m-auto text-center" data-testid="cook-done">
                  <p className="text-[clamp(32px,6vw,56px)] font-bold tracking-[-0.02em]">
                    {t('enjoy')}
                  </p>
                  <p className="mt-2 text-[17px] text-fg-muted">{t('enjoyHint')}</p>
                  <div
                    className="mt-7 flex justify-center gap-1"
                    role="group"
                    aria-label={t('rating')}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-label={t('stars', { count: n })}
                        aria-pressed={recipe.rating === n}
                        onClick={() => actions.mark.mutate({ id: recipe.id, rating: n })}
                        className="p-1.5 transition active:scale-90"
                      >
                        <Star
                          className={cn(
                            'size-10',
                            (recipe.rating ?? 0) >= n
                              ? 'fill-current text-[var(--c-orange)]'
                              : 'text-fg-subtle/60',
                          )}
                          strokeWidth={1.5}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {list && (
              <aside
                className="w-[min(340px,78vw)] shrink-0 overflow-y-auto border-l border-border bg-bg-sidebar px-4 py-5 max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:top-[84px] max-sm:shadow-popover"
                aria-label={t('ingredients')}
              >
                <p className="mb-2 px-1 text-[13px] text-fg-muted">{servingsText}</p>
                <ul>
                  {recipe.ingredients.map((line, i) => {
                    if (isHeading(line))
                      return (
                        <li key={i} className="mt-4 px-1 text-[14px] font-semibold">
                          {headingText(line)}
                        </li>
                      );
                    const q = quantity(line);
                    const on = checked.has(i);
                    return (
                      <li key={i}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() =>
                            setChecked((old) => {
                              const next = new Set(old);
                              if (!next.delete(i)) next.add(i);
                              return next;
                            })
                          }
                          className={cn(
                            'w-full rounded-lg px-1 py-2 text-left text-[16px] leading-snug',
                            on && 'text-fg-subtle line-through',
                          )}
                        >
                          {q.amount && <b className="tabular-nums">{q.amount} </b>}
                          {q.name}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </aside>
            )}
          </div>

          {timers.length > 0 && (
            <div
              className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-3 sm:justify-center sm:px-8"
              data-testid="cook-timers"
            >
              {timers.map((x) => (
                <TimerChip key={x.id} timer={x} large />
              ))}
            </div>
          )}
          <footer className="grid shrink-0 grid-cols-[1fr_2fr] gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-auto sm:w-[560px]">
            <button
              type="button"
              disabled={at === 0}
              onClick={() => go(at - 1)}
              className={cn(nav, 'bg-active')}
              data-testid="cook-prev"
            >
              <ArrowLeft />
              <span className="max-sm:sr-only">{t('back')}</span>
            </button>
            {finished ? (
              <button
                type="button"
                onClick={() => {
                  actions.cooked.mutate({ id: recipe.id, day });
                  onClose();
                }}
                className={cn(nav, 'bg-accent text-white hover:bg-accent-hover')}
                data-testid="cook-finish"
              >
                <Check />
                {t('cookedToday')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => go(at + 1)}
                className={cn(nav, 'bg-accent text-white hover:bg-accent-hover')}
                data-testid="cook-next"
              >
                {t(at === steps.length - 1 ? 'cookLast' : 'next')}
                <ArrowRight />
              </button>
            )}
          </footer>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
