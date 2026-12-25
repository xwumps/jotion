'use client';

import {
  activateTab,
  activeTabIndex,
  addTab,
  MAX_TAB_TITLE,
  MAX_TABS,
  moveTab,
  removeTab,
  renameTab,
  Tabs,
} from '@jotion/editor';
import { cn } from '@jotion/ui';
import type { Transaction } from '@tiptap/pm/state';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditorState,
  type NodeViewProps,
} from '@tiptap/react';
import { ArrowLeft, ArrowRight, ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { stopWidgetEvents, useEditable } from './shared';

function RenameInput({
  title,
  label,
  onDone,
}: {
  title: string;
  label: string;
  onDone: (title: string | null, enter: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(title);
  const done = useRef(false);
  useEffect(() => ref.current?.select(), []);
  const finish = (v: string | null, enter = false) => {
    if (done.current) return;
    done.current = true;
    onDone(v, enter);
  };
  return (
    <input
      ref={ref}
      autoFocus
      value={draft}
      maxLength={MAX_TAB_TITLE}
      aria-label={label}
      size={Math.max(6, draft.length + 1)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(draft.trim())}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        finish(e.key === 'Enter' ? draft.trim() : null, true);
      }}
      onPaste={(e) => e.stopPropagation()}
      className="h-7 max-w-[240px] rounded-md bg-bg px-2 text-[14px] font-medium outline-none ring-2 ring-accent touch:h-9 touch:text-[16px]"
      data-testid="tab-rename"
    />
  );
}

function TabsView({ node, editor, getPos }: NodeViewProps) {
  const t = useTranslations('widgets.tabs');
  const editable = useEditable(editor);
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => activeTabIndex(e.state, node),
  });
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; dx: number } | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const tabs = Array.from({ length: node.childCount }, (_, i) => ({
    id: String(node.child(i).attrs.id ?? i),
    title: String(node.child(i).attrs.title ?? ''),
  }));
  const run = (make: (pos: number) => Transaction | null) => {
    const pos = getPos();
    const tr = pos === undefined ? null : make(pos);
    if (tr) editor.view.dispatch(tr);
  };
  const activate = (i: number) => run((pos) => activateTab(editor.state, pos, i));

  // Offener Reiter bleibt in einer langen Leiste sichtbar
  useEffect(() => {
    const el = bar.current;
    const item = el?.querySelector<HTMLElement>(`[data-tab-index="${active}"]`);
    if (!el || !item) return;
    const left = item.offsetLeft - el.offsetLeft;
    if (left < el.scrollLeft) el.scrollLeft = left;
    else if (left + item.offsetWidth > el.scrollLeft + el.clientWidth)
      el.scrollLeft = left + item.offsetWidth - el.clientWidth;
  }, [active, tabs.length]);

  // Sortieren mit der Maus; auf Touch wischt der Finger durch die Leiste, dort hilft das Menü
  const startDrag = (from: number) => (e: ReactPointerEvent) => {
    dragged.current = false;
    if (!editable || e.button !== 0 || e.pointerType === 'touch' || !bar.current) return;
    const centers = Array.from(bar.current.querySelectorAll<HTMLElement>('[data-tab-index]')).map(
      (x) => x.getBoundingClientRect().left + x.offsetWidth / 2,
    );
    const startX = e.clientX;
    let to = from;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!dragged.current && Math.abs(dx) < 6) return;
      dragged.current = true;
      const center = centers[from]! + dx;
      to = centers.filter((c, i) => i !== from && c < center).length;
      setDrag({ from, to, dx });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDrag(null);
      if (ev.type === 'pointerup' && dragged.current)
        run((pos) => moveTab(editor.state, pos, from, to));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <NodeViewWrapper className="jt-tabs-view" data-type="tabs" data-id={node.attrs.id}>
      <div
        ref={bar}
        className="jt-tabbar"
        contentEditable={false}
        role="tablist"
        aria-label={t('label')}
        data-widget-ui
        data-testid="tabs-bar"
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!step || (e.target as HTMLElement).getAttribute('role') !== 'tab') return;
          e.preventDefault();
          const next = (active + step + tabs.length) % tabs.length;
          activate(next);
          bar.current
            ?.querySelector<HTMLElement>(`[data-tab-index="${next}"] [role="tab"]`)
            ?.focus();
        }}
      >
        {tabs.map((tab, i) => (
          <div
            key={tab.id}
            data-tab-index={i}
            className={cn('jt-tab-item group/tab', i === active && 'is-active')}
            style={
              drag?.from === i ? { transform: `translateX(${drag.dx}px)`, zIndex: 1 } : undefined
            }
            data-drop={
              drag && drag.to === i && drag.from !== i
                ? drag.to > drag.from
                  ? 'after'
                  : 'before'
                : undefined
            }
          >
            {editable && renaming === tab.id ? (
              <RenameInput
                title={tab.title}
                label={t('rename')}
                onDone={(title, enter) => {
                  setRenaming(null);
                  if (title !== null) run((pos) => renameTab(editor.state, pos, i, title));
                  if (enter) editor.view.focus();
                }}
              />
            ) : (
              <button
                type="button"
                role="tab"
                aria-selected={i === active}
                tabIndex={i === active ? 0 : -1}
                // Der Editor behält den Fokus, der Cursor wandert mit in den neuen Reiter
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={startDrag(i)}
                onClick={() => !dragged.current && activate(i)}
                onDoubleClick={() => editable && setRenaming(tab.id)}
                className="max-w-[240px] truncate"
                data-testid={`tab-${i}`}
              >
                {tab.title || t('untitled')}
              </button>
            )}
            {editable && i === active && renaming !== tab.id && (
              <Menu>
                <MenuTrigger asChild>
                  <button
                    type="button"
                    className="jt-tab-menu"
                    aria-label={t('menu')}
                    data-testid="tab-menu"
                  >
                    <ChevronDown className="size-3.5" />
                  </button>
                </MenuTrigger>
                {/* Fokus nicht zurück auf den Knopf, sonst endet das Umbenennen sofort wieder */}
                <MenuContent className="w-[200px]" onCloseAutoFocus={(e) => e.preventDefault()}>
                  <MenuItem icon={Pencil} onSelect={() => setRenaming(tab.id)}>
                    {t('rename')}
                  </MenuItem>
                  {i > 0 && (
                    <MenuItem
                      icon={ArrowLeft}
                      onSelect={() => run((pos) => moveTab(editor.state, pos, i, i - 1))}
                    >
                      {t('moveLeft')}
                    </MenuItem>
                  )}
                  {i < tabs.length - 1 && (
                    <MenuItem
                      icon={ArrowRight}
                      onSelect={() => run((pos) => moveTab(editor.state, pos, i, i + 1))}
                    >
                      {t('moveRight')}
                    </MenuItem>
                  )}
                  {tabs.length > 1 && (
                    <>
                      <MenuSeparator />
                      <MenuItem
                        icon={Trash2}
                        onSelect={() => run((pos) => removeTab(editor.state, pos, i))}
                      >
                        {t('delete')}
                      </MenuItem>
                    </>
                  )}
                </MenuContent>
              </Menu>
            )}
          </div>
        ))}
        {editable && tabs.length < MAX_TABS && (
          <button
            type="button"
            className="jt-tab-add"
            aria-label={t('add')}
            title={t('add')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              run((pos) => addTab(editor.state, pos, t('newTitle', { n: tabs.length + 1 })));
              // Gleich benennen; Enter führt danach in den Inhalt
              const pos = getPos();
              const added = pos === undefined ? null : editor.state.doc.nodeAt(pos)?.lastChild;
              setRenaming((added?.attrs.id as string | undefined) ?? null);
            }}
            data-testid="tab-add"
          >
            <Plus className="size-4" />
          </button>
        )}
      </div>
      <NodeViewContent className="jt-tabs-content" />
    </NodeViewWrapper>
  );
}

export const TabsNode = Tabs.extend({
  addNodeView: () => ReactNodeViewRenderer(TabsView, { stopEvent: stopWidgetEvents }),
});
