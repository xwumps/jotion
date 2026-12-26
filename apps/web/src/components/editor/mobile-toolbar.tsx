'use client';

import type { Editor } from '@tiptap/react';
import {
  AtSign,
  Bold,
  ImageIcon,
  Italic,
  Keyboard,
  MessageSquare,
  Plus,
  Redo2,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { useIsTouch } from '@/lib/touch';
import { measureSoftKeyboard, visibleBottomInset } from '@/lib/soft-keyboard';

/**
 * Handy: Leiste über der Bildschirmtastatur (wie in Notion), nur solange der Editor den Fokus hat.
 * Die Lage folgt dem sichtbaren Bereich (visualViewport), damit sie auf der Tastatur sitzt.
 */
export function MobileToolbar({
  editor,
  onComment,
  onAi,
}: {
  editor: Editor;
  onComment?: (blockId: string, quote: string) => void;
  /** KI: mit Auswahl überarbeiten, sonst schreiben; fehlt ohne eingerichteten Anbieter */
  onAi?: () => void;
}) {
  const t = useTranslations('editor.toolbar');
  const touch = useIsTouch();
  const [focused, setFocused] = useState(false);
  const [bottom, setBottom] = useState(0);
  const [, setVersion] = useState(0);

  useEffect(() => {
    const on = () => setFocused(true);
    const off = () => setFocused(false);
    // Fett/Kursiv zeigen den Zustand an der Auswahl
    const tick = () => setVersion((v) => v + 1);
    editor.on('focus', on);
    editor.on('blur', off);
    editor.on('selectionUpdate', tick);
    setFocused(editor.isFocused);
    return () => {
      editor.off('focus', on);
      editor.off('blur', off);
      editor.off('selectionUpdate', tick);
    };
  }, [editor]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let open = false;
    const update = () => {
      setBottom(visibleBottomInset());
      // Beim Zoomen schrumpft der sichtbare Bereich auch, das ist keine Tastatur
      if (vv.scale > 1.01) return;
      // Höhe der Tastatur ohne Verschiebung des sichtbaren Bereichs (siehe measureSoftKeyboard)
      const keyboard = measureSoftKeyboard();
      if (keyboard > 120) open = true;
      else if (open && keyboard < 40) {
        open = false;
        // 1.3.10: Schließt man die Bildschirmtastatur über ihre eigene Taste (iPad unten rechts,
        // Zurück auf Android), bleibt der Fokus im Editor. Dann öffnete das nächste Antippen nur
        // diese Leiste und erst das zweite die Tastatur. Ohne Fokus öffnet ein Tippen sie sofort.
        if (editor.isFocused && window.matchMedia('(hover: none)').matches) editor.commands.blur();
      }
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [editor]);

  // 1.3.11: Beim Schreiben am unteren Rand scrollt der Editor die Zeile über Leiste und Tastatur,
  // sonst verschwand die Schreibmarke hinter der Leiste
  const shown = touch && focused;
  useEffect(() => {
    if (editor.isDestroyed) return;
    const below = shown ? bottom + 44 : 0;
    editor.view.setProps({
      scrollThreshold: { top: 0, left: 0, right: 0, bottom: below },
      scrollMargin: { top: 5, left: 5, right: 5, bottom: below + 16 },
    });
  }, [editor, shown, bottom]);

  if (!shown || typeof document === 'undefined') return null;

  const run = (fn: () => void) => (e: React.PointerEvent | React.MouseEvent) => {
    // Fokus im Editor lassen, sonst schließt die Tastatur
    e.preventDefault();
    fn();
  };
  // 1.3.11: Die Menüs für / und @ öffnen nur am Zeilenanfang oder nach einem Leerzeichen
  const trigger = (char: string) => {
    const { $from } = editor.state.selection;
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
    return before === '' || /\s$/.test(before) ? char : ` ${char}`;
  };
  const comment = () => {
    const { from, to, $from } = editor.state.selection;
    const block = $from.node(1) ?? $from.parent;
    const id = typeof block?.attrs.id === 'string' ? block.attrs.id : null;
    if (id && onComment) onComment(id, editor.state.doc.textBetween(from, to, ' ').slice(0, 300));
  };

  const items: [string, ComponentType<{ className?: string }>, () => void, boolean?][] = [
    ['insert', Plus, () => editor.chain().focus().insertContent(trigger('/')).run()],
    ...(onAi ? [['ai', Sparkles, onAi] as [string, typeof Sparkles, () => void]] : []),
    ['image', ImageIcon, () => editor.chain().focus().insertMedia('image').run()],
    ['mention', AtSign, () => editor.chain().focus().insertContent(trigger('@')).run()],
    ['bold', Bold, () => editor.chain().focus().toggleBold().run(), editor.isActive('bold')],
    [
      'italic',
      Italic,
      () => editor.chain().focus().toggleItalic().run(),
      editor.isActive('italic'),
    ],
    ...(onComment
      ? ([['comment', MessageSquare, comment]] as [
          string,
          ComponentType<{ className?: string }>,
          () => void,
        ][])
      : []),
    ['undo', Undo2, () => editor.chain().focus().undo().run()],
    ['redo', Redo2, () => editor.chain().focus().redo().run()],
  ];

  return createPortal(
    <div
      role="toolbar"
      aria-label={t('label')}
      className="fixed inset-x-0 z-40 flex h-11 items-center gap-0.5 overflow-x-auto border-t border-border bg-bg-sidebar px-1 print:hidden"
      style={{ bottom }}
      data-testid="mobile-toolbar"
    >
      {items.map(([key, Icon, fn, active]) => (
        <button
          key={key}
          type="button"
          onPointerDown={run(fn)}
          onClick={(e) => e.preventDefault()}
          aria-label={t(key)}
          aria-pressed={active}
          className="flex size-10 shrink-0 items-center justify-center rounded-md text-fg-muted active:bg-pressed aria-pressed:text-accent"
          data-testid={`mobile-toolbar-${key}`}
        >
          <Icon className="size-5" />
        </button>
      ))}
      <button
        type="button"
        onPointerDown={run(() => editor.commands.blur())}
        aria-label={t('hideKeyboard')}
        className="ml-auto flex size-10 shrink-0 items-center justify-center rounded-md text-fg-muted active:bg-pressed"
        data-testid="mobile-toolbar-done"
      >
        <Keyboard className="size-5" />
      </button>
    </div>,
    document.body,
  );
}
