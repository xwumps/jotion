'use client';

import type { BoardElement } from '@jotion/editor/board';
import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { textColor } from './element-view';
import { center } from './geometry';
import { layoutText, LINE_HEIGHT, textArea, textSize } from './text';

const SAVE_MS = 400;

/** Textfeld genau über dem Element; speichert beim Tippen gebremst und beim Verlassen sofort. */
export function TextEditor({
  el,
  view,
  onSave,
  onDone,
}: {
  el: BoardElement;
  view: { x: number; y: number; k: number };
  onSave: (text: string) => void;
  onDone: (text: string, byKey: boolean) => void;
}) {
  const t = useTranslations('boards');
  const ref = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(el.text);
  const byKey = useRef(false);
  const latest = useRef({ text, onSave, onDone });
  latest.current = { text, onSave, onDone };
  const saved = useRef(el.text);
  const finished = useRef(false);

  useEffect(() => {
    if (text === saved.current) return;
    const timer = setTimeout(() => {
      saved.current = text;
      latest.current.onSave(text);
    }, SAVE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const done = () => {
    if (finished.current) return;
    finished.current = true;
    latest.current.onDone(latest.current.text, byKey.current);
  };
  const doneRef = useRef(done);
  doneRef.current = done;
  useEffect(() => {
    const field = ref.current;
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(field.value.length, field.value.length);
  }, []);

  const live = { ...el, text };
  const frame = el.type === 'frame';
  const free = el.type === 'text';
  const { lines, font } = frame ? { lines: [''], font: 14 } : layoutText(live);
  const lh = font * LINE_HEIGHT;
  const c = center(el);
  const w = frame
    ? Math.max(160, el.w)
    : free
      ? Math.max(textSize(live).w, font) + 4
      : textArea(el).w;
  const h = Math.max(1, lines.length) * lh;
  const x = frame || free ? el.x : c.x - w / 2;
  const y = frame ? el.y - 26 : free ? el.y : c.y - h / 2;
  // Der Browser scrollt sonst die Fläche zum Cursor
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  });
  return (
    <textarea
      ref={ref}
      value={text}
      onChange={(e) => setText(frame ? e.target.value.replace(/\n/g, ' ') : e.target.value)}
      onBlur={done}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape' || (e.key === 'Enter' && (frame || e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          byKey.current = true;
          doneRef.current();
        }
      }}
      placeholder={free ? t('typeText') : undefined}
      aria-label={t('editText')}
      rows={1}
      spellCheck
      className="absolute left-0 top-0 z-[1] resize-none overflow-hidden border-0 bg-transparent p-0 outline-none placeholder:text-fg-subtle"
      style={{
        width: Math.max(w, free && !text ? 140 : 0),
        height: h + 2,
        transformOrigin: '0 0',
        transform: `translate(${x * view.k + view.x}px, ${y * view.k + view.y}px) scale(${view.k})`,
        fontSize: font,
        lineHeight: `${lh}px`,
        fontWeight: frame ? 600 : 400,
        textAlign: frame || free ? 'left' : 'center',
        color: textColor(el),
        caretColor: textColor(el),
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      }}
      data-testid="board-text-input"
    />
  );
}
