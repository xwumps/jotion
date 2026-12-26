'use client';

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Editor } from '@tiptap/react';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { revealInTabs } from '@jotion/editor';
import { cn } from '@jotion/ui';
import { CaseSensitive, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { findMatches, type Match } from '@/lib/find-in-doc';

interface FindState {
  query: string;
  matchCase: boolean;
  current: number;
  matches: Match[];
  deco: DecorationSet;
}
type FindMeta = Partial<Pick<FindState, 'query' | 'matchCase' | 'current'>>;

const key = new PluginKey<FindState>('jotion-find');
const EMPTY: FindState = {
  query: '',
  matchCase: false,
  current: 0,
  matches: [],
  deco: DecorationSet.empty,
};

/** Hebt Fundstellen hervor; gesucht wird erst, wenn die Leiste offen ist */
export const FindReplace = Extension.create({
  name: 'findReplace',
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key,
        state: {
          init: () => EMPTY,
          apply(tr, old) {
            const meta = tr.getMeta(key) as FindMeta | undefined;
            if (!meta && (!tr.docChanged || !old.query)) return old;
            const next = { ...old, ...meta };
            if (!next.query) return EMPTY;
            const matches =
              tr.docChanged || meta?.query !== undefined || meta?.matchCase !== undefined
                ? findMatches(tr.doc, next.query, next.matchCase)
                : old.matches;
            const current = matches.length ? Math.min(next.current, matches.length - 1) : 0;
            const deco = DecorationSet.create(
              tr.doc,
              matches.map((m, i) =>
                Decoration.inline(m.from, m.to, {
                  class: i === current ? 'jt-find jt-find-current' : 'jt-find',
                }),
              ),
            );
            return { ...next, matches, current, deco };
          },
        },
        props: { decorations: (state) => key.getState(state)?.deco },
      }),
    ];
  },
});

export const OPEN_FIND_EVENT = 'jotion:find';

/** Leiste „Suchen und Ersetzen“ oben rechts auf der Seite */
export function FindBar({ editor, editable }: { editor: Editor; editable: boolean }) {
  const t = useTranslations('find');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [info, setInfo] = useState({ current: 0, total: 0 });
  const input = useRef<HTMLInputElement>(null);

  const send = useCallback(
    (meta: FindMeta) => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(key, meta));
    },
    [editor],
  );
  const scrollToCurrent = useCallback(() => {
    // Erst nach dem Zeichnen gibt es die Markierung
    requestAnimationFrame(() => {
      const el = editor.isDestroyed ? null : editor.view.dom.querySelector('.jt-find-current');
      if (!el) return;
      revealInTabs(editor.view, el);
      el.scrollIntoView({ block: 'center' });
    });
  }, [editor]);

  useEffect(() => {
    const show = () => {
      const { from, to } = editor.state.selection;
      const selected = editor.state.doc.textBetween(from, to, '\n');
      if (selected && !selected.includes('\n') && selected.length < 200) setQuery(selected);
      setOpen(true);
      // Falls die Leiste schon offen ist
      input.current?.select();
    };
    const onKey = (e: KeyboardEvent) => {
      // Strg+H wie in anderen Programmen; auf dem Mac blendet ⌘H die App aus
      if (e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener(OPEN_FIND_EVENT, show);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(OPEN_FIND_EVENT, show);
      window.removeEventListener('keydown', onKey);
    };
  }, [editor]);

  useEffect(() => {
    const update = () => {
      const s = key.getState(editor.state);
      setInfo({ current: s?.current ?? 0, total: s?.matches.length ?? 0 });
    };
    editor.on('transaction', update);
    return () => {
      editor.off('transaction', update);
    };
  }, [editor]);

  useEffect(() => {
    send({ query: open ? query : '', matchCase, current: 0 });
    if (open && query) scrollToCurrent();
  }, [open, query, matchCase, send, scrollToCurrent]);

  const close = useCallback(() => {
    setOpen(false);
    editor.commands.focus(undefined, { scrollIntoView: false });
  }, [editor]);

  useEffect(() => {
    if (!open) return;
    input.current?.select();
    // Auch ohne Fokus in der Leiste, etwa nach "Alle": der Knopf ist dann abgeschaltet
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!open) return null;

  const step = (by: number) => {
    if (!info.total) return;
    send({ current: (info.current + by + info.total) % info.total });
    scrollToCurrent();
  };
  const replace = (all: boolean) => {
    const s = key.getState(editor.state);
    if (!editable || !s?.matches.length) return;
    const targets = all ? s.matches : [s.matches[s.current]!];
    // Eigener Schritt für Rückgängig, sonst nähme es auch gerade Getipptes mit zurück
    yUndoPluginKey.getState(editor.state)?.undoManager.stopCapturing();
    const tr = editor.state.tr;
    // Von hinten nach vorn, damit die Positionen davor gültig bleiben
    for (const m of [...targets].reverse())
      if (replacement) tr.insertText(replacement, m.from, m.to);
      else tr.delete(m.from, m.to);
    editor.view.dispatch(tr);
    scrollToCurrent();
  };
  const field =
    'h-8 min-w-0 flex-1 rounded-md border border-border bg-bg px-2 text-[14px] outline-none focus:border-accent touch:h-10 touch:text-[16px]';
  const icon =
    'flex size-8 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-hover disabled:opacity-40 touch:size-10 [&_svg]:size-4';
  const action =
    'h-8 shrink-0 rounded-md px-2.5 text-[13px] hover:bg-hover disabled:opacity-40 touch:h-10';
  return (
    <div
      role="search"
      aria-label={t('title')}
      className="fixed right-3 top-14 z-40 flex w-[min(400px,calc(100vw-24px))] flex-col gap-1.5 rounded-xl bg-bg-elevated p-2 shadow-popover print:hidden"
      data-testid="find-bar"
    >
      <div className="flex items-center gap-1">
        <input
          ref={input}
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          }}
          placeholder={t('find')}
          aria-label={t('find')}
          className={field}
          data-testid="find-input"
        />
        <span
          className="min-w-12 text-center text-[12px] tabular-nums text-fg-subtle"
          aria-live="polite"
          data-testid="find-count"
        >
          {query ? `${info.total ? info.current + 1 : 0}/${info.total}` : ''}
        </span>
        <button
          type="button"
          className={cn(icon, matchCase && 'bg-active text-fg')}
          aria-pressed={matchCase}
          aria-label={t('matchCase')}
          title={t('matchCase')}
          onClick={() => setMatchCase((v) => !v)}
          data-testid="find-case"
        >
          <CaseSensitive />
        </button>
        <button
          type="button"
          className={icon}
          disabled={!info.total}
          onClick={() => step(-1)}
          aria-label={t('prev')}
        >
          <ChevronUp />
        </button>
        <button
          type="button"
          className={icon}
          disabled={!info.total}
          onClick={() => step(1)}
          aria-label={t('next')}
        >
          <ChevronDown />
        </button>
        <button type="button" className={icon} onClick={close} aria-label={t('close')}>
          <X />
        </button>
      </div>
      {editable && (
        <div className="flex items-center gap-1">
          <input
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              replace(false);
            }}
            placeholder={t('replace')}
            aria-label={t('replace')}
            className={field}
            data-testid="replace-input"
          />
          <button
            type="button"
            className={action}
            disabled={!info.total}
            onClick={() => replace(false)}
            data-testid="replace-one"
          >
            {t('replaceOne')}
          </button>
          <button
            type="button"
            className={action}
            disabled={!info.total}
            onClick={() => replace(true)}
            data-testid="replace-all"
          >
            {t('replaceAll')}
          </button>
        </div>
      )}
    </div>
  );
}
