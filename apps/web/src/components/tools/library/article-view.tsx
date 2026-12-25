'use client';

import {
  type ArticleBlock,
  type LibraryHighlightDto,
  type LibraryItemDetailDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ALargeSmall, Check, Highlighter, Minus, Plus, Type } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { markRuns, selectionSpots, type TextSpot } from '@/lib/library';
import { useIsTouch } from '@/lib/touch';
import { IconButton } from '../../ui/icon-button';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import { primaryButton } from './item-dialog';
import type { useItemActions } from './use-library';

const KEY = 'jotion:reader';
const SIZES = [16, 18, 20, 23, 26];
interface ReaderPrefs {
  size: number;
  serif: boolean;
}

/** Schrift des Lesemodus: persönliche Vorliebe je Browser */
function useReaderPrefs(): [ReaderPrefs, (p: Partial<ReaderPrefs>) => void] {
  const [prefs, setPrefs] = useState<ReaderPrefs>({ size: 18, serif: true });
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<ReaderPrefs>;
      setPrefs({
        size: SIZES.includes(saved.size ?? 0) ? saved.size! : 18,
        serif: saved.serif !== false,
      });
    } catch {
      /* Standard behalten */
    }
  }, []);
  return [
    prefs,
    (p) => {
      const next = { ...prefs, ...p };
      setPrefs(next);
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* ohne Speicher gilt es bis zum Neuladen */
      }
    },
  ];
}

export function ArticleView({
  item,
  article,
  actions,
}: {
  item: LibraryItemDetailDto;
  article: ArticleBlock[];
  actions: ReturnType<typeof useItemActions>;
}) {
  const t = useTranslations('library');
  const root = useRef<HTMLDivElement>(null);
  const [prefs, setPrefs] = useReaderPrefs();
  const { update, mark, unmark } = actions;
  const { mutate: save } = update;
  const report = useCallback(
    (progress: number) => save({ id: item.id, progress }),
    [save, item.id],
  );
  useReadingPosition(root, article.length, item, report);
  const at = SIZES.indexOf(prefs.size);

  return (
    <article className="min-w-0" data-testid="library-article">
      <div className="mb-5 flex items-center gap-1 border-b border-border pb-2 text-fg-muted">
        <ALargeSmall className="mr-1 size-4.5" aria-hidden />
        <span className="sr-only">{t('textSize')}</span>
        <IconButton
          className="size-8"
          aria-label={t('smaller')}
          title={t('smaller')}
          disabled={at <= 0}
          onClick={() => setPrefs({ size: SIZES[at - 1]! })}
        >
          <Minus />
        </IconButton>
        <IconButton
          className="size-8"
          aria-label={t('larger')}
          title={t('larger')}
          disabled={at >= SIZES.length - 1}
          onClick={() => setPrefs({ size: SIZES[at + 1]! })}
          data-testid="library-larger"
        >
          <Plus />
        </IconButton>
        <button
          type="button"
          aria-pressed={prefs.serif}
          onClick={() => setPrefs({ serif: !prefs.serif })}
          className={cn(
            'ml-1 flex h-8 items-center gap-1.5 rounded-full px-3 font-serif text-[14px] hover:bg-hover touch:h-10',
            prefs.serif && 'bg-active text-fg',
          )}
        >
          <Type className="size-3.5" aria-hidden />
          {t('serif')}
        </button>
        {item.minutes && (
          <span className="ml-auto text-[13px]">{t('minutes', { minutes: item.minutes })}</span>
        )}
      </div>
      <div
        ref={root}
        className={cn('max-w-[68ch] leading-[1.7]', prefs.serif && 'font-serif')}
        style={{ fontSize: prefs.size }}
        data-testid="library-text"
      >
        <Blocks
          blocks={article}
          highlights={item.highlights}
          removeLabel={t('removeHighlight')}
          onRemove={(highlightId) => unmark.mutate({ id: item.id, highlightId })}
        />
      </div>
      <SelectionButton
        root={root}
        onMark={(marks) => mark.mutate({ id: item.id, marks })}
        label={t('mark')}
      />
      <div className="mt-10 flex max-w-[68ch] justify-center border-t border-border pt-8">
        {item.status === 'done' ? (
          <p className="flex items-center gap-1.5 text-[14px] font-medium text-[var(--c-green)]">
            <Check className="size-4" />
            {t('finished')}
          </p>
        ) : (
          <button
            type="button"
            className={primaryButton}
            onClick={() => update.mutate({ id: item.id, status: 'done' })}
            data-testid="library-finish"
          >
            <Check />
            {t('finish')}
          </button>
        )}
      </div>
    </article>
  );
}

/**
 * Merkt sich, wie weit gelesen wurde (in Prozent der Blöcke), und springt beim nächsten Öffnen
 * dorthin. Zählt erst nach dem ersten Scrollen, damit bloßes Öffnen nichts verändert.
 */
function useReadingPosition(
  root: RefObject<HTMLDivElement | null>,
  count: number,
  item: LibraryItemDetailDto,
  report: (progress: number) => void,
) {
  const start = useRef(item.status === 'active' ? item.progress : 0);
  const done = useRef(item.status === 'done');
  useEffect(() => {
    done.current = item.status === 'done';
  }, [item.status]);

  useEffect(() => {
    const el = root.current;
    if (!el || !count) return;
    const blocks = [...el.querySelectorAll<HTMLElement>('[data-block]')];
    let reached = start.current;
    let sent = start.current;
    let scrolled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (reached > 5 && reached < 98)
      blocks
        .find((b) => ((Number(b.dataset.block) + 1) / count) * 100 >= reached)
        ?.scrollIntoView({ block: 'end' });

    const flush = () => {
      clearTimeout(timer);
      if (reached <= sent || done.current) return;
      sent = reached;
      report(reached);
    };
    const note = () => {
      if (!scrolled) return;
      let last = -1;
      for (const b of seen) last = Math.max(last, b);
      // Ganz fertig ist man erst mit dem Knopf am Ende
      const now = Math.min(99, Math.round(((last + 1) / count) * 100));
      if (now <= reached) return;
      reached = now;
      clearTimeout(timer);
      timer = setTimeout(flush, 1200);
    };
    const seen = new Set<number>();
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const n = Number((e.target as HTMLElement).dataset.block);
        if (e.isIntersecting) seen.add(n);
        else seen.delete(n);
      }
      note();
    });
    blocks.forEach((b) => observer.observe(b));
    const onMove = () => {
      if (scrolled) return;
      scrolled = true;
      note();
    };
    // Nur echte Gesten: das Springen zur letzten Stelle löst auch ein Scroll-Ereignis aus
    const events = ['wheel', 'touchmove', 'keydown'] as const;
    for (const e of events) window.addEventListener(e, onMove, { passive: true });
    return () => {
      observer.disconnect();
      for (const e of events) window.removeEventListener(e, onMove);
      flush();
    };
  }, [root, count, report]);
}

const Blocks = memo(function Blocks({
  blocks,
  highlights,
  removeLabel,
  onRemove,
}: {
  blocks: ArticleBlock[];
  highlights: LibraryHighlightDto[];
  removeLabel: string;
  onRemove: (id: string) => void;
}) {
  return blocks.map((b, i) => {
    if (b.k === 'img')
      return (
        <img
          key={i}
          src={b.src}
          alt={b.alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="my-6 max-h-[70vh] max-w-full rounded-lg"
          onError={(e) => (e.currentTarget.style.display = 'none')}
        />
      );
    const marks = highlights.filter((h) => h.block === i);
    const content = markRuns(b.r, marks).map((run, n) => {
      let node: ReactNode = run.s;
      if (run.c)
        node = (
          <code className="rounded bg-active px-1 py-0.5 font-mono text-[0.85em]">{node}</code>
        );
      if (run.b) node = <strong>{node}</strong>;
      if (run.i) node = <em>{node}</em>;
      if (run.a)
        node = (
          <a
            href={run.a}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="underline decoration-fg-subtle underline-offset-[3px] hover:decoration-current"
          >
            {node}
          </a>
        );
      return run.mark ? (
        <Mark key={n} id={run.mark} label={removeLabel} onRemove={onRemove}>
          {node}
        </Mark>
      ) : (
        <Fragment key={n}>{node}</Fragment>
      );
    });
    const common = { 'data-block': i, 'data-testid': 'library-block' };
    switch (b.k) {
      case 'h2':
        return (
          <h2
            key={i}
            {...common}
            className="mb-3 mt-10 text-[1.35em] font-bold leading-snug first:mt-0"
          >
            {content}
          </h2>
        );
      case 'h3':
        return (
          <h3 key={i} {...common} className="mb-2 mt-7 text-[1.12em] font-bold leading-snug">
            {content}
          </h3>
        );
      case 'quote':
        return (
          <blockquote
            key={i}
            {...common}
            className="my-5 whitespace-pre-line border-l-[3px] border-fg-subtle pl-4 italic text-fg-muted"
          >
            {content}
          </blockquote>
        );
      case 'li':
        // Punkt oder Nummer steht außerhalb des gezählten Textes
        return (
          <p
            key={i}
            {...common}
            data-marker={b.n === undefined ? '•' : `${b.n}.`}
            className="relative my-2 whitespace-pre-line pl-7 before:absolute before:left-1 before:text-fg-subtle before:content-[attr(data-marker)]"
          >
            {content}
          </p>
        );
      case 'code':
        return (
          <pre
            key={i}
            {...common}
            className="my-5 overflow-x-auto rounded-lg bg-bg-sidebar p-4 font-mono text-[0.78em] leading-relaxed"
          >
            {content}
          </pre>
        );
      default:
        return (
          <p
            key={i}
            {...common}
            className="my-[1.1em] whitespace-pre-line [overflow-wrap:anywhere]"
          >
            {content}
          </p>
        );
    }
  });
});

/** Markierte Stelle; Antippen bietet an, sie zu entfernen */
function Mark({
  id,
  label,
  onRemove,
  children,
}: {
  id: string;
  label: string;
  onRemove: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <mark
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.click()}
          // Beim Auswählen von Text über die Stelle hinweg nichts öffnen
          onClick={(e) => !document.getSelection()?.isCollapsed && e.preventDefault()}
          className="cursor-pointer rounded-[2px] bg-[color-mix(in_srgb,var(--app)_32%,transparent)] text-inherit"
          data-mark={id}
          data-testid="library-mark"
        >
          {children}
        </mark>
      </PopoverTrigger>
      <PopoverContent className="p-1" align="center">
        <button
          type="button"
          onClick={() => onRemove(id)}
          className="h-8 rounded-lg px-2.5 text-[14px] hover:bg-hover touch:h-10"
          data-testid="library-unmark"
        >
          {label}
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** Knopf "Markieren" an der Auswahl; auf dem Handy unten, dort liegt oben das Menü des Systems */
function SelectionButton({
  root,
  onMark,
  label,
}: {
  root: RefObject<HTMLDivElement | null>;
  onMark: (spots: TextSpot[]) => void;
  label: string;
}) {
  const touch = useIsTouch();
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const check = () => {
      const sel = document.getSelection();
      const range = sel?.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
      if (!range || !root.current?.contains(range.commonAncestorContainer)) return setAt(null);
      const box = range.getBoundingClientRect();
      setAt({
        x: Math.min(window.innerWidth - 70, Math.max(70, box.left + box.width / 2)),
        y: Math.max(8, box.top - 46),
      });
    };
    document.addEventListener('selectionchange', check);
    // Beim Scrollen wandert die Auswahl mit
    window.addEventListener('scroll', check, true);
    return () => {
      document.removeEventListener('selectionchange', check);
      window.removeEventListener('scroll', check, true);
    };
  }, [root]);
  if (!at) return null;
  return createPortal(
    <button
      type="button"
      // Auswahl behalten, bis der Klick ankommt
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        const sel = document.getSelection();
        if (!root.current || !sel?.rangeCount) return;
        const spots = selectionSpots(root.current, sel.getRangeAt(0));
        sel.removeAllRanges();
        if (spots.length) onMark(spots);
      }}
      className={cn(
        'fixed z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-fg font-medium text-bg shadow-popover',
        touch ? 'left-1/2 h-12 px-5 text-[15px]' : 'h-9 px-3.5 text-[13px]',
      )}
      style={
        touch ? { bottom: 'calc(24px + env(safe-area-inset-bottom))' } : { left: at.x, top: at.y }
      }
      data-testid="library-mark-button"
    >
      <Highlighter className="size-4" aria-hidden />
      {label}
    </button>,
    document.body,
  );
}
