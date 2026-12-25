'use client';

import { jotionExtensions } from '@jotion/editor';
import type { PageContentDto, PageDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Presentation,
  RotateCcw,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { apiGet } from '@/lib/api-client';
import { coverStyle } from '@/lib/covers';
import { pageHref } from '@/lib/format';
import { toSlides, type DocJson, type Slide } from '@/lib/slides';
import { useDocumentTitle } from '@/lib/use-document-title';
import { EditorPageContext } from '../editor/editor-context';
import { nodeViewOverrides } from '../editor/node-views';
import { PageIcon } from './page-icon';

/** Breite der gedachten Folie; sie wird auf den Bildschirm skaliert, damit alles gleich aussieht */
const WIDE = 1280;
const NARROW = 620;
/** Kleiner wird der Text nicht, dann lässt sich die Folie scrollen */
const MIN_FIT = 0.55;

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (s: number) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;

/** Hält Folie und Notizfenster auf demselben Stand (nur in diesem Browser) */
function useSharedIndex(pageId: string, count: number) {
  const [index, setIndex] = useState(0);
  const channel = useRef<BroadcastChannel | null>(null);
  const latest = useRef(0);
  latest.current = index;
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(`jotion:present:${pageId}`);
    channel.current = ch;
    ch.onmessage = (e: MessageEvent<number | 'ask'>) => {
      if (e.data === 'ask') ch.postMessage(latest.current);
      else setIndex(e.data);
    };
    ch.postMessage('ask');
    return () => {
      channel.current = null;
      ch.close();
    };
  }, [pageId]);
  const go = useCallback(
    (to: number) => {
      const next = Math.max(0, Math.min(count - 1, to));
      setIndex(next);
      channel.current?.postMessage(next);
    },
    [count],
  );
  return [Math.min(index, Math.max(0, count - 1)), go] as const;
}

/** Tasten wie in anderen Programmen; Presenter senden Bild auf und Bild ab */
function useSlideKeys(handlers: {
  next: () => void;
  prev: () => void;
  first: () => void;
  last: () => void;
  exit: () => void;
  fullscreen?: () => void;
  notes?: () => void;
}) {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      // Leertaste und Enter gehören einem fokussierten Knopf
      if (target?.closest('button, a') && (e.key === ' ' || e.key === 'Enter')) return;
      const h = latest.current;
      const run = {
        ArrowRight: h.next,
        ArrowDown: h.next,
        PageDown: h.next,
        ' ': e.shiftKey ? h.prev : h.next,
        Enter: h.next,
        ArrowLeft: h.prev,
        ArrowUp: h.prev,
        PageUp: h.prev,
        Backspace: h.prev,
        Home: h.first,
        End: h.last,
        Escape: h.exit,
        f: h.fullscreen,
        n: h.notes,
      }[e.key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function SlideBody({ slide }: { slide: Slide }) {
  const extensions = useMemo(() => jotionExtensions({ overrides: nodeViewOverrides }), []);
  const editor = useEditor(
    {
      extensions,
      editable: false,
      immediatelyRender: false,
      content: { type: 'doc', content: slide.nodes } as object,
      editorProps: { attributes: { class: 'jt-editor jt-slide' } },
    },
    [slide],
  );
  return <EditorContent editor={editor} />;
}

function TitleSlide({ page }: { page: PageDto }) {
  const tc = useTranslations('common');
  return (
    <div className="flex h-full flex-col items-center justify-center gap-8 text-center">
      {page.icon && <PageIcon icon={page.icon} size={110} />}
      <h1 className="text-balance text-[76px] font-bold leading-[1.1]" data-testid="slide-title">
        {page.title || tc('untitled')}
      </h1>
      <p className="text-[26px] text-fg-muted">{page.createdBy.name}</p>
    </div>
  );
}

/** Folie in fester Breite, auf das Fenster skaliert; zu volle Folien werden kleiner gesetzt */
function Stage({ children, id }: { children: React.ReactNode; id: number }) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [fit, setFit] = useState(1);
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const measure = () => setBox({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const width = box && box.w < box.h ? NARROW : WIDE;
  const scale = box ? box.w / width : 1;
  const height = box ? box.h / scale : 0;
  const padY = width === WIDE ? 56 : 48;
  const space = height - 2 * padY;

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || !box) return;
    const measure = () => {
      const natural = el.scrollHeight;
      if (natural > 0) setFit(Math.max(MIN_FIT, Math.min(1, space / natural)));
    };
    measure();
    // Bilder und Diagramme kommen später dazu
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [box, space, id]);

  if (!box) return null;
  return (
    <div
      className="absolute left-0 top-0 origin-top-left overflow-y-auto overflow-x-hidden"
      style={{ width, height, transform: `scale(${scale})` }}
      data-testid="slide-stage"
    >
      <div
        className={cn('flex min-h-full', width === WIDE ? 'px-[90px]' : 'px-[36px]')}
        style={{ paddingTop: padY, paddingBottom: padY }}
      >
        <div
          className="m-auto w-full"
          style={fit < 1 ? { height: (inner.current?.scrollHeight ?? 0) * fit } : undefined}
        >
          <div
            ref={inner}
            style={
              fit < 1
                ? { transform: `scale(${fit})`, transformOrigin: 'top left', width: '100%' }
                : undefined
            }
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

const barButton =
  'flex size-9 items-center justify-center rounded-full text-fg-muted hover:bg-hover disabled:opacity-30 touch:size-11 [&_svg]:size-5';

export function PresentView({ pageId, notesWindow }: { pageId: string; notesWindow: boolean }) {
  const t = useTranslations('present');
  const tc = useTranslations('common');
  const router = useRouter();
  const page = useQuery({
    queryKey: ['printPage', pageId],
    queryFn: () => apiGet<PageDto>(`/pages/${pageId}`),
    retry: false,
  });
  const content = useQuery({
    queryKey: ['printContent', pageId],
    queryFn: () => apiGet<PageContentDto>(`/pages/${pageId}/content`),
    retry: false,
    // Während des Vortrags nicht neu laden, sonst springt die Folie
    refetchOnWindowFocus: false,
  });
  const slides = useMemo(
    () => (content.data ? toSlides(content.data.doc as DocJson) : []),
    [content.data],
  );
  // Folie 0 ist der Seitentitel
  const count = slides.length + 1;
  const [index, go] = useSharedIndex(pageId, count);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  useDocumentTitle(page.data ? `${page.data.title || tc('untitled')} | Jotion` : null);

  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    if (notesWindow) window.close();
    else if (page.data) router.push(pageHref(page.data.workspaceId, page.data.id));
    else router.back();
  }, [notesWindow, page.data, router]);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }, []);
  const openNotes = useCallback(() => {
    window.open(`/present/${pageId}?notes=1`, `jotion-notes-${pageId}`, 'width=720,height=640');
  }, [pageId]);

  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useSlideKeys({
    next: () => go(index + 1),
    prev: () => go(index - 1),
    first: () => go(0),
    last: () => go(count - 1),
    exit,
    fullscreen: notesWindow ? undefined : toggleFull,
    notes: notesWindow ? undefined : openNotes,
  });

  // Leiste und Mauszeiger verschwinden nach kurzer Ruhe
  useEffect(() => {
    if (notesWindow) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 2500);
    };
    wake();
    const events = ['mousemove', 'touchstart', 'focusin'] as const;
    for (const e of events) window.addEventListener(e, wake);
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, wake);
    };
  }, [notesWindow]);

  const touch = useRef<{ x: number; y: number } | null>(null);

  if (page.isError || content.isError)
    return (
      <div className="flex h-dvh items-center justify-center text-[14px] text-fg-muted">
        {t('notFound')}
      </div>
    );
  const p = page.data;
  if (!p || !content.data) return <div className="h-dvh bg-bg" aria-busy="true" />;
  const slide = index > 0 ? slides[index - 1] : undefined;

  if (notesWindow)
    return (
      <NotesView
        index={index}
        count={count}
        slide={slide}
        next={slides[index]}
        title={p.title || tc('untitled')}
        go={go}
      />
    );

  return (
    <EditorPageContext.Provider value={{ workspaceId: p.workspaceId, pageId }}>
      <div
        className={cn(
          'fixed inset-0 overflow-hidden bg-bg text-fg',
          p.settings.font === 'serif' && 'font-serif',
          p.settings.font === 'mono' && 'font-mono',
          idle && 'cursor-none',
        )}
        onClick={(e) => {
          // Links, Toggles und Datenbanken auf der Folie bleiben bedienbar
          const el = e.target as HTMLElement;
          if (el.closest('a, button, input, summary, video, audio, iframe, [data-type="database"]'))
            return;
          if (window.getSelection()?.toString()) return;
          go(e.clientX < window.innerWidth / 3 ? index - 1 : index + 1);
        }}
        onTouchStart={(e) => {
          const at = e.touches[0]!;
          touch.current = { x: at.clientX, y: at.clientY };
        }}
        onTouchEnd={(e) => {
          const from = touch.current;
          touch.current = null;
          const to = e.changedTouches[0]!;
          if (!from) return;
          const dx = to.clientX - from.x;
          if (Math.abs(dx) < 50 || Math.abs(dx) < 2 * Math.abs(to.clientY - from.y)) return;
          go(dx < 0 ? index + 1 : index - 1);
        }}
        data-testid="present"
      >
        {index === 0 && p.cover && (
          <div className="absolute inset-x-0 top-0 h-[26vh]" style={coverStyle(p.cover)} />
        )}
        <Stage id={index}>
          {slide ? <SlideBody key={index} slide={slide} /> : <TitleSlide page={p} />}
        </Stage>
        <div
          className={cn(
            'absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-bg-elevated px-1.5 py-1 shadow-popover transition-opacity duration-300',
            idle && 'pointer-events-none opacity-0',
          )}
          onClick={(e) => e.stopPropagation()}
          data-testid="present-bar"
        >
          <button
            type="button"
            className={barButton}
            disabled={index === 0}
            onClick={() => go(index - 1)}
            aria-label={t('prev')}
          >
            <ChevronLeft />
          </button>
          <span
            className="min-w-14 text-center text-[13px] tabular-nums text-fg-muted"
            data-testid="slide-number"
            aria-live="polite"
          >
            {index + 1} / {count}
          </span>
          <button
            type="button"
            className={barButton}
            disabled={index === count - 1}
            onClick={() => go(index + 1)}
            aria-label={t('next')}
            data-testid="slide-next"
          >
            <ChevronRight />
          </button>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden />
          <button
            type="button"
            className={cn(barButton, 'touch:hidden')}
            onClick={openNotes}
            aria-label={t('notesWindow')}
            title={`${t('notesWindow')} (N)`}
            data-testid="present-notes"
          >
            <Presentation />
          </button>
          <button
            type="button"
            className={barButton}
            onClick={toggleFull}
            aria-label={t(full ? 'exitFullscreen' : 'fullscreen')}
            title={`${t(full ? 'exitFullscreen' : 'fullscreen')} (F)`}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
          <button
            type="button"
            className={barButton}
            onClick={exit}
            aria-label={t('exit')}
            title={`${t('exit')} (Esc)`}
            data-testid="present-exit"
          >
            <X />
          </button>
        </div>
        <div
          className="absolute bottom-0 left-0 h-[3px] bg-accent transition-[width] duration-300"
          style={{ width: `${((index + 1) / count) * 100}%` }}
          aria-hidden
        />
      </div>
    </EditorPageContext.Provider>
  );
}

/** Zweites Fenster für die vortragende Person: Notizen, nächste Folie und Zeit */
function NotesView({
  index,
  count,
  slide,
  next,
  title,
  go,
}: {
  index: number;
  count: number;
  slide: Slide | undefined;
  next: Slide | undefined;
  title: string;
  go: (to: number) => void;
}) {
  const t = useTranslations('present');
  const [start, setStart] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex h-dvh flex-col bg-bg text-fg" data-testid="present-notes-view">
      <header className="flex items-center gap-3 border-b border-border px-5 py-3">
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
          {slide ? slide.title : title}
        </span>
        <span className="text-[20px] font-semibold tabular-nums">
          {clock(Math.max(0, Math.floor((now - start) / 1000)))}
        </span>
        <button
          type="button"
          className={barButton}
          onClick={() => {
            setStart(Date.now());
            setNow(Date.now());
          }}
          aria-label={t('resetClock')}
        >
          <RotateCcw />
        </button>
      </header>
      <div
        className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap px-5 py-4 text-[20px] leading-relaxed"
        data-testid="present-notes-text"
      >
        {slide?.notes || <span className="text-[15px] text-fg-subtle">{t('noNotes')}</span>}
      </div>
      <footer className="flex items-center gap-3 border-t border-border px-5 py-3">
        <span className="min-w-0 flex-1 truncate text-[14px] text-fg-muted">
          {next ? t('upNext', { title: next.title }) : t('lastSlide')}
        </span>
        <button
          type="button"
          className={barButton}
          disabled={index === 0}
          onClick={() => go(index - 1)}
          aria-label={t('prev')}
        >
          <ChevronLeft />
        </button>
        <span className="text-[13px] tabular-nums text-fg-muted">
          {index + 1} / {count}
        </span>
        <button
          type="button"
          className={barButton}
          disabled={index === count - 1}
          onClick={() => go(index + 1)}
          aria-label={t('next')}
          data-testid="notes-next"
        >
          <ChevronRight />
        </button>
      </footer>
    </div>
  );
}
