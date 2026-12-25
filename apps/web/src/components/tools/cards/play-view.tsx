'use client';

import type { CardSessionDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { Check, Flame, Trophy, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiGet, errorMessage } from '@/lib/api-client';
import {
  checkAnswer,
  choices,
  gameCards,
  MIN_CARDS,
  PAIRS,
  points,
  ROUND,
  saveResult,
  shuffle,
  type GameCard,
  type GameMode,
} from '@/lib/card-games';
import { toolHref } from '@/lib/tools';
import { useDocumentTitle } from '@/lib/use-document-title';
import { Confetti } from '../../ui/confetti';
import { IconButton } from '../../ui/icon-button';
import { Spinner } from '../../ui/pending';

const mainBtn =
  'h-12 rounded-xl bg-accent px-6 text-[15px] font-medium text-white hover:bg-accent-hover';
const plainBtn = 'h-12 rounded-xl border border-border px-6 text-[15px] font-medium hover:bg-hover';

interface Result {
  /** Punkte oder beim Zuordnen Zehntelsekunden */
  score: number;
  right: number;
  total: number;
  missed: GameCard[];
  record: boolean;
}

/** Lernspiele auf ganzer Fläche: Quiz, Tippen und Zuordnen. Ohne Einfluss auf die Wiederholungen. */
export function PlayView({ ws, deck, mode }: { ws: string; deck?: string; mode: GameMode }) {
  const t = useTranslations('cards.play');
  const router = useRouter();
  useDocumentTitle(`${t(`modes.${mode}.name`)} | Jotion`);
  const back = toolHref(ws, 'cards');
  const q = useQuery({
    queryKey: ['cardSession', ws, deck, 'play'],
    queryFn: () =>
      apiGet<CardSessionDto>(
        `/workspaces/${ws}/cards/session?${new URLSearchParams({ all: '1', ...(deck ? { deck } : {}) })}`,
      ),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
    retry: false,
  });
  const cards = useMemo(() => gameCards(q.data?.cards ?? [], mode), [q.data, mode]);
  const [round, setRound] = useState<{ n: number; only?: GameCard[] }>({ n: 0 });
  const [result, setResult] = useState<Result | null>(null);
  const picked = useMemo(
    () => shuffle(round.only ?? cards).slice(0, mode === 'match' ? PAIRS : ROUND),
    [round, cards, mode],
  );

  const finish = useCallback(
    (r: Omit<Result, 'record'>) =>
      // Eine Runde nur mit den Fehlern ist kürzer und zählt nicht als Rekord
      setResult({ ...r, record: !round.only && r.right > 0 && saveResult(mode, deck, r.score) }),
    [round.only, mode, deck],
  );
  const again = (only?: GameCard[]) => {
    setResult(null);
    setRound((r) => ({ n: r.n + 1, only }));
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && router.push(back);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [router, back]);

  let body: ReactNode;
  if (q.isPending)
    body = (
      <Center>
        <Spinner className="size-5 text-fg-subtle" />
      </Center>
    );
  else if (q.isError || cards.length < MIN_CARDS[mode])
    body = (
      <Center>
        <p className="max-w-[420px] text-[15px] text-fg-muted" data-testid="play-few">
          {q.isError ? errorMessage(q.error) : t('tooFew', { count: MIN_CARDS[mode] })}
        </p>
        <button type="button" className={plainBtn} onClick={() => router.push(back)}>
          {t('close')}
        </button>
      </Center>
    );
  else if (result)
    body = (
      <Summary mode={mode} result={result} onAgain={again} onClose={() => router.push(back)} />
    );
  else if (mode === 'match') body = <Match key={round.n} cards={picked} onDone={finish} />;
  else body = <Questions key={round.n} mode={mode} cards={picked} all={cards} onDone={finish} />;

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-bg pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
      data-testid="play"
    >
      <header className="flex h-12 shrink-0 items-center gap-3 px-3">
        <IconButton
          className="size-8"
          aria-label={t('close')}
          onClick={() => router.push(back)}
          data-testid="play-close"
        >
          <X />
        </IconButton>
        <h1 className="text-[15px] font-semibold">{t(`modes.${mode}.name`)}</h1>
      </header>
      {body}
    </div>
  );
}

function Center({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 pb-16 text-center">
      {children}
    </div>
  );
}

/** Quiz und Tippen: eine Frage nach der anderen, mit Punkten und Serie */
function Questions({
  mode,
  cards,
  all,
  onDone,
}: {
  mode: 'quiz' | 'type';
  cards: GameCard[];
  all: GameCard[];
  onDone: (r: Omit<Result, 'record'>) => void;
}) {
  const t = useTranslations('cards.play');
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [missed, setMissed] = useState<GameCard[]>([]);
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState<{ given: string; ok: boolean; close: boolean } | null>(null);
  const card = cards[index]!;
  const options = useMemo(() => (mode === 'quiz' ? choices(card, all) : []), [mode, card, all]);

  const give = (given: string) => {
    if (answer) return;
    const res =
      mode === 'quiz' ? (given === card.back ? 'right' : 'wrong') : checkAnswer(given, card.back);
    const ok = res !== 'wrong';
    setAnswer({ given, ok, close: res === 'close' });
    if (ok) {
      setScore(score + points(combo));
      setCombo(combo + 1);
    } else {
      setCombo(0);
      setMissed([...missed, card]);
    }
  };
  const next = useCallback(() => {
    setAnswer(null);
    setText('');
    if (index + 1 < cards.length) setIndex(index + 1);
    else onDone({ score, right: cards.length - missed.length, total: cards.length, missed });
  }, [index, cards.length, score, missed, onDone]);

  // Richtig: von selbst weiter. Bei Fehlern und Tippfehlern bleibt Zeit zum Lesen
  useEffect(() => {
    if (!answer?.ok || answer.close) return;
    const id = setTimeout(next, 750);
    return () => clearTimeout(id);
  }, [answer, next]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const typing = (e.target as HTMLElement).closest('input');
      if (answer && e.key === 'Enter') next();
      else if (!answer && !typing && options[Number(e.key) - 1]) give(options[Number(e.key) - 1]!);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-4 pb-8">
      <div className="flex items-center gap-3 text-[14px] tabular-nums">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-hover"
          role="progressbar"
          aria-label={t('progress')}
          aria-valuenow={index}
          aria-valuemax={cards.length}
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300"
            style={{ width: `${((index + (answer ? 1 : 0)) / cards.length) * 100}%` }}
          />
        </div>
        <span
          className={cn(
            'flex items-center gap-1 font-medium transition-opacity',
            combo < 2 ? 'opacity-0' : 'text-[var(--c-orange)]',
          )}
          aria-hidden={combo < 2}
        >
          <Flame className="size-4" />
          {combo}
        </span>
        <span className="font-semibold" data-testid="play-score">
          {t('points', { count: score })}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-center py-8" key={index}>
        <p className="text-center text-[13px] text-fg-subtle">{card.card.deck}</p>
        <h2
          className="mt-2 text-center text-[26px] font-semibold leading-snug sm:text-[30px]"
          data-testid="play-question"
        >
          {card.front}
        </h2>

        {mode === 'quiz' ? (
          <div className="mt-8 grid gap-2.5 sm:grid-cols-2">
            {options.map((o, i) => {
              const right = !!answer && o === card.back;
              const wrong = !!answer && !answer.ok && o === answer.given;
              return (
                <button
                  key={o}
                  type="button"
                  disabled={!!answer}
                  onClick={() => give(o)}
                  className={cn(
                    'flex min-h-16 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-[15px] font-medium transition-colors',
                    right
                      ? 'jt-pop border-[var(--c-green)] bg-[var(--cb-green)]'
                      : wrong
                        ? 'jt-shake border-[var(--c-red)] bg-[var(--cb-red)]'
                        : cn('border-border', answer ? 'opacity-50' : 'hover:border-accent'),
                  )}
                  data-testid="play-option"
                  data-right={right || undefined}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-hover text-[12px] text-fg-muted">
                    {right ? (
                      <Check className="size-4" />
                    ) : wrong ? (
                      <X className="size-4" />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className="min-w-0 break-words">{o}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <form
            method="post"
            className="mt-8"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) give(text);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              readOnly={!!answer}
              autoFocus
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={t('typeHere')}
              aria-label={t('typeHere')}
              className={cn(
                'h-14 w-full rounded-2xl border-2 bg-bg px-4 text-center text-[18px] outline-none',
                !answer
                  ? 'border-border focus:border-accent'
                  : answer.ok
                    ? 'jt-pop border-[var(--c-green)] bg-[var(--cb-green)]'
                    : 'jt-shake border-[var(--c-red)] bg-[var(--cb-red)]',
              )}
              data-testid="play-input"
            />
          </form>
        )}

        <div className="mt-5 flex min-h-24 flex-col items-center gap-3 text-center" role="status">
          {answer ? (
            <>
              <p className="text-[15px]" data-testid="play-feedback" data-ok={answer.ok}>
                {t(answer.close ? 'almost' : answer.ok ? 'right' : 'wrong')}{' '}
                {(!answer.ok || answer.close) && (
                  <strong className="font-semibold">{card.back}</strong>
                )}
              </p>
              {(!answer.ok || answer.close) && (
                <button type="button" className={mainBtn} onClick={next} data-testid="play-next">
                  {t('next')}
                </button>
              )}
            </>
          ) : (
            mode === 'type' && (
              <button
                type="button"
                className="h-9 rounded-md px-3 text-[14px] text-fg-muted hover:bg-hover"
                onClick={() => give('')}
                data-testid="play-skip"
              >
                {t('dontKnow')}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}

interface Tile {
  id: string;
  pair: number;
  text: string;
}

/** Zuordnen: Frage und Antwort antippen, so schnell es geht; jeder Fehler kostet eine Sekunde */
function Match({
  cards,
  onDone,
}: {
  cards: GameCard[];
  onDone: (r: Omit<Result, 'record'>) => void;
}) {
  const t = useTranslations('cards.play');
  const [tiles] = useState<Tile[]>(() =>
    shuffle(
      cards.flatMap((c, pair) => [
        { id: `f${pair}`, pair, text: c.front },
        { id: `b${pair}`, pair, text: c.back },
      ]),
    ),
  );
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  const [faults, setFaults] = useState<number[]>([]);
  const [sel, setSel] = useState<Tile | null>(null);
  const [gone, setGone] = useState<number[]>([]);
  const [bad, setBad] = useState<string[]>([]);
  const tenths = Math.round((now - start) / 100) + faults.length * 10;

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);

  const tap = (x: Tile) => {
    if (gone.includes(x.pair) || bad.length) return;
    if (!sel || sel.id === x.id) return setSel(sel ? null : x);
    setSel(null);
    if (sel.pair === x.pair) {
      const all = [...gone, x.pair];
      setGone(all);
      if (all.length === cards.length) {
        const missed = [...new Set(faults)].map((i) => cards[i]!);
        const score = Math.round((Date.now() - start) / 100) + faults.length * 10;
        // Letztes Paar noch verschwinden lassen
        setTimeout(() => onDone({ score, right: cards.length, total: cards.length, missed }), 350);
      }
    } else {
      setFaults([...faults, sel.pair]);
      setBad([sel.id, x.id]);
      setTimeout(() => setBad([]), 350);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-1 flex-col px-3 pb-6">
      <p
        className="py-2 text-center text-[28px] font-bold tabular-nums"
        role="timer"
        data-testid="play-time"
      >
        {(tenths / 10).toFixed(1)}
      </p>
      <div className="grid flex-1 auto-rows-fr grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
        {tiles.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => tap(x)}
            disabled={gone.includes(x.pair)}
            aria-pressed={sel?.id === x.id}
            className={cn(
              'flex min-h-20 items-center justify-center overflow-hidden rounded-2xl border-2 p-2 text-center text-[14px] font-medium transition-all duration-300 sm:text-[16px]',
              gone.includes(x.pair)
                ? 'scale-75 border-[var(--c-green)] opacity-0'
                : bad.includes(x.id)
                  ? 'jt-shake border-[var(--c-red)] bg-[var(--cb-red)]'
                  : sel?.id === x.id
                    ? 'border-accent bg-accent/10'
                    : 'border-border bg-bg-elevated hover:border-accent/60',
            )}
            data-testid="play-tile"
            data-pair={x.pair}
          >
            <span className="line-clamp-5 min-w-0 break-words">{x.text}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-[13px] text-fg-subtle">{t('matchHint')}</p>
    </div>
  );
}

function Summary({
  mode,
  result: r,
  onAgain,
  onClose,
}: {
  mode: GameMode;
  result: Result;
  onAgain: (only?: GameCard[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations('cards.play');
  const share = r.right / r.total;
  return (
    <Center>
      {(r.record || share === 1) && <Confetti />}
      <div className="flex flex-col items-center gap-2" data-testid="play-summary">
        <Trophy
          className={cn('size-14', share >= 0.5 ? 'text-[var(--c-yellow)]' : 'text-fg-subtle')}
          strokeWidth={1.6}
          aria-hidden
        />
        <h2 className="text-[28px] font-bold tracking-tight">
          {t(share === 1 ? 'perfect' : share >= 0.6 ? 'good' : 'keepGoing')}
        </h2>
        <p className="text-[17px] font-medium tabular-nums">
          {mode === 'match'
            ? t('time', { seconds: (r.score / 10).toFixed(1) })
            : t('result', { right: r.right, total: r.total, points: r.score })}
        </p>
        {r.record && (
          <p className="rounded-full bg-[var(--cb-yellow)] px-3 py-1 text-[13px] font-medium">
            {t('record')}
          </p>
        )}
      </div>
      {r.missed.length > 0 && (
        <div className="w-full max-w-[460px] text-left">
          <h3 className="mb-1 text-[13px] font-medium text-fg-muted">{t('missed')}</h3>
          <ul className="max-h-[30vh] divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {r.missed.map((c, i) => (
              <li key={i} className="px-3 py-2 text-[14px]">
                <span className="font-medium">{c.front}</span>
                <span className="block text-fg-muted">{c.back}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className={mainBtn}
          onClick={() => onAgain()}
          data-testid="play-again"
        >
          {t('again')}
        </button>
        {mode !== 'match' && r.missed.length > 0 && (
          <button
            type="button"
            className={plainBtn}
            onClick={() => onAgain(r.missed)}
            data-testid="play-missed"
          >
            {t('onlyMissed')}
          </button>
        )}
        <button type="button" className={plainBtn} onClick={onClose} data-testid="play-done">
          {t('close')}
        </button>
      </div>
    </Center>
  );
}
