'use client';

import type { CardRating, CardReviewDto, CardSessionDto, StudyCardDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { PartyPopper, Undo2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPost, ApiClientError, errorMessage } from '@/lib/api-client';
import { toolHref } from '@/lib/tools';
import { useDocumentTitle } from '@/lib/use-document-title';
import { IconButton } from '../../ui/icon-button';
import { Spinner } from '../../ui/pending';
import { Tooltip } from '../../ui/tooltip';
import { CardContent } from './card-content';
import { formatInterval } from './interval';

const RATINGS: { rating: CardRating; key: string; color: string }[] = [
  { rating: 1, key: 'again', color: 'text-[var(--c-red)]' },
  { rating: 2, key: 'hard', color: 'text-[var(--c-orange)]' },
  { rating: 3, key: 'good', color: 'text-[var(--c-green)]' },
  { rating: 4, key: 'easy', color: 'text-[var(--c-blue)]' },
];
/** Üben ohne Wertung kennt nur "noch einmal" und "gewusst" */
const PRACTICE = [RATINGS[0]!, { ...RATINGS[2]!, key: 'known' }];

interface State {
  /** Vorne liegt die aktuelle Karte */
  queue: StudyCardDto[];
  done: number;
  counts: Record<CardRating, number>;
}
const EMPTY: State = { queue: [], done: 0, counts: { 1: 0, 2: 0, 3: 0, 4: 0 } };

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Lernmodus: eine Karte nach der anderen, ohne Ablenkung, mit Tastatur oder Daumen */
export function LearnView({
  ws,
  deck,
  practice,
}: {
  ws: string;
  deck?: string;
  practice: boolean;
}) {
  const t = useTranslations('cards');
  const locale = useLocale();
  const router = useRouter();
  useDocumentTitle(`${t('learn')} | Jotion`);
  const params = new URLSearchParams({
    ...(deck ? { deck } : {}),
    ...(practice ? { all: '1' } : {}),
  });
  const session = useQuery({
    queryKey: ['cardSession', ws, deck, practice],
    queryFn: () => apiGet<CardSessionDto>(`/workspaces/${ws}/cards/session?${params}`),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
    retry: false,
  });
  const [state, setState] = useState<State>(EMPTY);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Stände vor jeder Bewertung, zum Rückgängigmachen */
  const [history, setHistory] = useState<{ before: State; reviewId: string | null }[]>([]);
  const [loadedAt, setLoadedAt] = useState(0);
  const startedAt = useRef(Date.now());

  const { data, dataUpdatedAt } = session;
  // Neue Sitzung übernehmen (beim Öffnen und nach "Weiter lernen")
  if (data && dataUpdatedAt !== loadedAt) {
    setLoadedAt(dataUpdatedAt);
    setState((s) => ({ ...s, queue: practice ? shuffle(data.cards) : data.cards }));
    setShown(false);
    setHistory([]);
  }

  const card = state.queue[0];
  const back = toolHref(ws, 'cards');

  const answer = async (rating: CardRating) => {
    if (!card || !shown || busy) return;
    let reviewId: string | null = null;
    let repeat: StudyCardDto | null = rating === 1 ? card : null;
    if (!practice) {
      setBusy(true);
      try {
        const res = await apiPost<CardReviewDto>('/cards/review', {
          pageId: card.pageId,
          blockId: card.blockId,
          reverse: card.reverse,
          rating,
        });
        reviewId = res.reviewId;
        repeat = res.again ? { ...card, isNew: false, next: res.next } : null;
      } catch (err) {
        toast.error(errorMessage(err));
        // Karte wurde inzwischen gelöscht: weiter mit der nächsten
        if (err instanceof ApiClientError && err.status === 404) {
          setState({ ...state, queue: state.queue.slice(1) });
          setShown(false);
        }
        return;
      } finally {
        setBusy(false);
      }
    }
    setHistory([...history, { before: state, reviewId }]);
    setState({
      queue: [...state.queue.slice(1), ...(repeat ? [repeat] : [])],
      done: state.done + (repeat ? 0 : 1),
      counts: { ...state.counts, [rating]: state.counts[rating] + 1 },
    });
    setShown(false);
  };

  const undo = async () => {
    const last = history.at(-1);
    if (!last || busy) return;
    if (last.reviewId) {
      setBusy(true);
      try {
        await apiDelete(`/cards/reviews/${last.reviewId}`);
      } catch (err) {
        toast.error(errorMessage(err));
        return;
      } finally {
        setBusy(false);
      }
    }
    setHistory(history.slice(0, -1));
    setState(last.before);
    setShown(true);
  };

  const buttons = practice ? PRACTICE : RATINGS;
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const el = e.target as HTMLElement;
    if (e.defaultPrevented || e.altKey || el.closest('input, textarea, [role="dialog"]')) return;
    if (e.key === 'Escape') router.push(back);
    else if (e.key.toLowerCase() === 'z' || e.key === 'Backspace') void undo();
    else if (e.ctrlKey || e.metaKey) return;
    else if (e.key === ' ' || e.key === 'Enter') {
      // Knöpfe und Links mit Fokus behalten ihre Taste
      if (!card || el.closest('a, button')) return;
      if (!shown) setShown(true);
      else if (e.key === ' ' && !e.repeat) void answer(3);
    } else if (/^[1-4]$/.test(e.key)) {
      const b = buttons[Number(e.key) - 1];
      if (!b || !shown || e.repeat) return;
      void answer(b.rating);
    } else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const total = state.done + state.queue.length;
  const answered = Object.values(state.counts).reduce((a, b) => a + b, 0);

  let body: ReactNode;
  if (session.isPending)
    body = (
      <Center>
        <Spinner className="size-5 text-fg-subtle" />
      </Center>
    );
  else if (session.isError)
    body = (
      <Center>
        <p className="text-[15px] text-fg-muted">{errorMessage(session.error)}</p>
        <BackLink href={back}>{t('back')}</BackLink>
      </Center>
    );
  else if (!card)
    body = (
      <Center testId="cards-summary">
        <PartyPopper className="size-9 text-accent" aria-hidden />
        <h2 className="text-[22px] font-semibold">{t(answered ? 'done' : 'nothingDue')}</h2>
        {answered > 0 && (
          <>
            <p className="text-[15px] text-fg-muted">
              {t('summary', {
                cards: state.done,
                minutes: Math.max(1, Math.round((Date.now() - startedAt.current) / 60_000)),
              })}
            </p>
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-[14px]">
              {buttons.map((b) => (
                <span key={b.key} className={b.color}>
                  {t(`rating.${b.key}`)}{' '}
                  <span className="font-medium tabular-nums">{state.counts[b.rating]}</span>
                </span>
              ))}
            </div>
          </>
        )}
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {!practice && (data?.open ?? 0) > (data?.cards.length ?? 0) && (
            <button
              type="button"
              onClick={() => void session.refetch()}
              className="h-10 rounded-lg bg-accent px-5 text-[15px] font-medium text-white hover:bg-accent-hover"
              data-testid="cards-continue"
            >
              {t('continue')}
            </button>
          )}
          <BackLink href={back}>{t('back')}</BackLink>
        </div>
      </Center>
    );
  else
    body = (
      <>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4" data-testid="learn-card">
          <div className="m-auto w-full max-w-[680px] py-6">
            <p className="mb-5 text-center text-[13px] text-fg-subtle">
              {card.deck || t('untitled')}
              {card.isNew && !practice && (
                <span className="ml-2 rounded-full bg-[var(--cb-blue)] px-2 py-0.5 text-[12px] text-[var(--c-blue)]">
                  {t('new')}
                </span>
              )}
            </p>
            <CardContent
              ws={ws}
              pageId={card.pageId}
              content={card.front}
              className="text-[22px] font-medium leading-snug"
              testId="card-front"
            />
            {shown && (
              <>
                <hr className="my-6 border-border" />
                <CardContent
                  ws={ws}
                  pageId={card.pageId}
                  content={card.back}
                  className="text-[18px]"
                  testId="card-back"
                />
              </>
            )}
          </div>
        </div>
        <div className="shrink-0 px-3 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 sm:pb-8">
          <div className="mx-auto max-w-[560px]">
            {shown ? (
              <div
                className={cn('grid gap-2', practice ? 'grid-cols-2' : 'grid-cols-4')}
                role="group"
                aria-label={t('rate')}
              >
                {buttons.map((b, i) => (
                  <button
                    key={b.key}
                    type="button"
                    disabled={busy}
                    onClick={() => void answer(b.rating)}
                    className="flex h-16 flex-col items-center justify-center rounded-xl border border-border transition-colors hover:bg-hover active:bg-pressed"
                    title={t('keyHint', { key: i + 1 })}
                    data-testid={`rate-${b.rating}`}
                  >
                    <span className={cn('text-[15px] font-medium', b.color)}>
                      {t(`rating.${b.key}`)}
                    </span>
                    {!practice && (
                      <span className="text-[12px] tabular-nums text-fg-subtle">
                        {formatInterval(card.next[b.rating - 1]!, locale)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShown(true)}
                className="h-16 w-full rounded-xl bg-accent text-[16px] font-medium text-white hover:bg-accent-hover"
                data-testid="card-reveal"
              >
                {t('reveal')}
              </button>
            )}
            <p className="mt-3 hidden text-center text-[12px] text-fg-subtle sm:block touch:hidden">
              {t(practice ? 'keysPractice' : 'keys')}
            </p>
          </div>
        </div>
      </>
    );

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col bg-bg pt-[env(safe-area-inset-top)]"
      data-testid="learn"
    >
      <header className="flex h-12 shrink-0 items-center gap-3 px-3">
        <Tooltip label={t('back')}>
          <IconButton
            className="size-8"
            aria-label={t('back')}
            onClick={() => router.push(back)}
            data-testid="learn-close"
          >
            <X />
          </IconButton>
        </Tooltip>
        <div
          className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-hover"
          role="progressbar"
          aria-label={t('progress')}
          aria-valuenow={state.done}
          aria-valuemax={total}
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300"
            style={{ width: `${total ? (state.done / total) * 100 : 0}%` }}
          />
        </div>
        <span className="text-[13px] tabular-nums text-fg-muted" data-testid="learn-progress">
          {state.done} / {total}
        </span>
        <Tooltip label={t('undo')}>
          <IconButton
            className="size-8 disabled:opacity-40"
            aria-label={t('undo')}
            disabled={!history.length || busy}
            onClick={() => void undo()}
            data-testid="learn-undo"
          >
            <Undo2 />
          </IconButton>
        </Tooltip>
      </header>
      {body}
    </div>
  );
}

function Center({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-16 text-center"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="flex h-10 items-center rounded-lg border border-border px-5 text-[15px] hover:bg-hover"
      data-testid="cards-overview"
    >
      {children}
    </Link>
  );
}
