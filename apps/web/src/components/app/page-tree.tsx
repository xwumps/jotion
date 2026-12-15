'use client';

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import type { PageScope, PageTreeNodeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { pageHref } from '@/lib/format';
import { useChildren, usePageActions } from '@/lib/hooks';
import { isMod } from '@/lib/keys';
import { usePageCommands } from '@/lib/page-commands';
import { useLongPress } from '@/lib/touch';
import { applySection, useSectionPref } from '@/lib/section-prefs';
import { openNewPage } from '@/lib/new-page-store';
import { useExpanded } from '@/lib/use-expanded';
import { PageIcon } from '../page/page-icon';
import { IconButton } from '../ui/icon-button';
import { PageItemMenu } from './page-item-menu';
import { SectionMenu, SectionMore } from './section-menu';

type DropPosition = 'before' | 'after' | 'inside';
interface DropTarget {
  kind: 'row' | 'section';
  id: string;
  position?: DropPosition;
  scope?: PageScope;
}

interface TreeCtx {
  ws: string;
  activePageId: string | undefined;
  expanded: Set<string>;
  toggle: (id: string, open?: boolean) => void;
  dragId: string | null;
  target: DropTarget | null;
  register: (node: PageTreeNodeDto) => void;
  nodeOf: (id: string) => PageTreeNodeDto | undefined;
}

const Ctx = createContext<TreeCtx | null>(null);
const useTree = () => useContext(Ctx)!;

/** DnD-Kontext für alle Baum-Abschnitte (Privat, Team), damit zwischen ihnen verschoben werden kann. */
export function PageTreeDnd({ ws, children }: { ws: string; children: ReactNode }) {
  const params = useParams<{ pageId?: string }>();
  const { expanded, toggle } = useExpanded(ws);
  const { move } = usePageActions(ws);
  const nodes = useRef(new Map<string, PageTreeNodeDto>());
  const [dragId, setDragId] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  // 1.2: nur Maus und Tastatur ziehen; auf Touch-Geräten scrollt der Finger, langes Drücken öffnet das Menü
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  );

  const register = useCallback((node: PageTreeNodeDto) => {
    nodes.current.set(node.id, node);
  }, []);

  /** Liegt candidate im Teilbaum von ancestorId (soweit bekannt)? */
  const isWithin = (candidate: string, ancestorId: string) => {
    let cur: string | null | undefined = candidate;
    for (let i = 0; cur && i < 100; i++) {
      if (cur === ancestorId) return true;
      cur = nodes.current.get(cur)?.parentId;
    }
    return false;
  };

  const onDragStart = (e: DragStartEvent) => setDragId(String(e.active.id));

  const onDragMove = (e: DragMoveEvent) => {
    const over = e.over;
    if (!over || !dragId) return setTarget(null);
    const data = over.data.current as { node?: PageTreeNodeDto; section?: PageScope } | undefined;
    if (data?.section)
      return setTarget({ kind: 'section', id: String(over.id), scope: data.section });
    const node = data?.node;
    if (!node || isWithin(node.id, dragId)) return setTarget(null);
    const pointerY = (e.activatorEvent as PointerEvent).clientY + e.delta.y;
    const ratio = (pointerY - over.rect.top) / over.rect.height;
    const position: DropPosition = ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside';
    setTarget({ kind: 'row', id: node.id, position, scope: node.scope });
  };

  const reset = () => {
    setDragId(null);
    setTarget(null);
  };

  const onDragEnd = (_e: DragEndEvent) => {
    const id = dragId;
    const t = target;
    reset();
    if (!id || !t) return;
    if (t.kind === 'section') {
      move.mutate({ id, parentId: null, scope: t.scope });
      return;
    }
    const node = nodes.current.get(t.id);
    if (!node || node.id === id) return;
    if (t.position === 'inside') {
      move.mutate({ id, parentId: node.id });
      toggle(node.id, true);
    } else {
      move.mutate({
        id,
        parentId: node.parentId,
        scope: node.scope,
        ...(t.position === 'before' ? { beforeId: node.id } : { afterId: node.id }),
      });
    }
  };

  const nodeOf = useCallback((id: string) => nodes.current.get(id), []);
  const ctx = useMemo<TreeCtx>(
    () => ({ ws, activePageId: params.pageId, expanded, toggle, dragId, target, register, nodeOf }),
    [ws, params.pageId, expanded, toggle, dragId, target, register, nodeOf],
  );
  const dragged = dragId ? nodes.current.get(dragId) : undefined;

  return (
    <Ctx.Provider value={ctx}>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={reset}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className="flex h-[30px] w-56 items-center gap-2 rounded-md bg-bg-elevated px-2 text-[14px] opacity-90 shadow-popover">
              <PageIcon icon={dragged.icon} />
              <span className="truncate">{dragged.title || '…'}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </Ctx.Provider>
  );
}

/** Abschnitt (Privat/Team) mit eigener Drop-Fläche für "ans Ende dieses Bereichs". */
/** Überschrift eines Bereichs der Seitenleiste, per Klick ein- und ausklappbar (wie in Notion) */
export function SectionHeader({
  title,
  folded,
  onFold,
  children,
}: {
  title: string;
  folded: boolean;
  onFold: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="group flex h-[28px] items-center px-2 touch:h-9">
      <button
        type="button"
        onClick={onFold}
        aria-expanded={!folded}
        className="-ml-1 flex items-center gap-1 rounded-md px-1 py-0.5 text-[13px] font-medium text-fg-subtle hover:bg-hover hover:text-fg-muted"
      >
        {title}
        <ChevronDown
          className={cn('size-3.5 transition-transform', folded && '-rotate-90')}
          aria-hidden
        />
      </button>
      {children}
    </div>
  );
}

export function TreeSection({
  scope,
  title,
  nodes,
  onAdd,
}: {
  scope: PageScope;
  title: string;
  nodes: PageTreeNodeDto[];
  onAdd: () => void;
}) {
  const t = useTranslations('sidebar');
  const locale = useLocale();
  const { ws, target } = useTree();
  const { setNodeRef } = useDroppable({ id: `section:${scope}`, data: { section: scope } });
  const isTarget = target?.kind === 'section' && target.scope === scope;
  const pref = useSectionPref(scope);
  const { visible, hidden } = applySection(nodes, pref, locale);

  const [folded, setFolded] = useState(false);

  return (
    <div className="mt-4" data-testid={`section-${scope}`}>
      <SectionHeader title={title} folded={folded} onFold={() => setFolded((f) => !f)}>
        <SectionMenu id={scope} title={title} className="ml-auto" />
        <IconButton
          onClick={onAdd}
          className="size-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 touch:opacity-100"
          aria-label={t('addPageIn', { section: title })}
        >
          <Plus />
        </IconButton>
      </SectionHeader>
      <div role="tree" aria-label={title} hidden={folded}>
        {visible.map((n) => (
          <TreeItem key={n.id} node={n} depth={0} />
        ))}
      </div>
      {!folded && (
        <SectionMore id={scope} ws={ws} title={title} items={nodes} hidden={hidden} onAdd={onAdd} />
      )}
      <div ref={setNodeRef} className={cn('mx-1 h-3 rounded', isTarget && 'bg-accent/15')}>
        {nodes.length === 0 && !isTarget && <span className="sr-only">{t('emptyTree')}</span>}
      </div>
      {!folded && (
        <button
          type="button"
          onClick={onAdd}
          className="-mt-3 flex h-[30px] w-full items-center gap-2 rounded-md px-2 text-[14px] text-fg-subtle hover:bg-hover"
          data-testid="section-add-new"
        >
          <Plus className="size-4" />
          {t('addNew')}
        </button>
      )}
    </div>
  );
}

/** Sichtbare Seiteneinträge der Seitenleiste in Lesereihenfolge (für die Pfeiltasten). */
function visibleRows(from: HTMLElement): HTMLElement[] {
  const root = from.closest('aside') ?? document;
  return [...root.querySelectorAll<HTMLElement>('[data-testid="tree-item"]')].filter(
    (el) => el.offsetParent !== null,
  );
}

/** Fokus auf den Titel-Link eines Eintrags (dort greifen die Tasten des Eintrags). */
function focusRow(row: Element | null | undefined) {
  row?.querySelector<HTMLElement>('[data-tree-link]')?.focus();
}

/** Zeile eines Eintrags aus seinem treeitem-Element. */
const rowOf = (item: Element | null | undefined) =>
  item?.querySelector(':scope > [data-testid="tree-item"]') ?? null;

function TreeItem({ node, depth }: { node: PageTreeNodeDto; depth: number }) {
  const t = useTranslations('sidebar');
  const tc = useTranslations('common');
  const { ws, activePageId, expanded, toggle, dragId, target, register, nodeOf } = useTree();
  const { update, move } = usePageActions(ws);
  const cmd = usePageCommands(ws);
  const router = useRouter();
  const open = expanded.has(node.id);
  const children = useChildren(node.id, open);
  const drag = useDraggable({ id: node.id, data: { node } });
  const drop = useDroppable({ id: `row:${node.id}`, data: { node } });

  useEffect(() => register(node), [node, register]);

  const [menuOpen, setMenuOpen] = useState(false);
  const longPress = useLongPress(() => setMenuOpen(true));
  const [renaming, setRenaming] = useState(false);
  const rowRef = useRef<HTMLDivElement | null>(null);

  const isTarget = target?.kind === 'row' && target.id === node.id;
  const active = activePageId === node.id;
  const indent = 8 + depth * 14;

  // Nach dem Schließen eines Menüs holt Radix den Fokus zurück; erst danach umbenennen
  const startRename = () => setTimeout(() => setRenaming(true), 0);
  const finishRename = (title: string | null) => {
    setRenaming(false);
    if (title !== null && title.trim() !== node.title)
      update.mutate({ id: node.id, title: title.trim() });
    setTimeout(() => focusRow(rowRef.current), 0);
  };

  /** Verschiebt die Seite vor bzw. hinter das vorige bzw. nächste Geschwister. */
  const moveAmongSiblings = (dir: -1 | 1) => {
    const item = rowRef.current?.parentElement;
    let sib = dir < 0 ? item?.previousElementSibling : item?.nextElementSibling;
    while (sib && sib.getAttribute('role') !== 'treeitem')
      sib = dir < 0 ? sib.previousElementSibling : sib.nextElementSibling;
    const sibId = sib?.getAttribute('data-id');
    const other = sibId ? nodeOf(sibId) : undefined;
    if (!other) return;
    move.mutate({
      id: node.id,
      parentId: other.parentId,
      scope: other.scope,
      ...(dir < 0 ? { beforeId: other.id } : { afterId: other.id }),
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Nur Tasten des Eintrags selbst, nicht aus Menüs oder dem Umbenennen-Feld
    if (renaming || (e.target as HTMLElement).tagName === 'INPUT') return;
    const row = rowRef.current;
    if (!row) return;
    const rows = visibleRows(row);
    const i = rows.indexOf(row);
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (isMod(e) && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      handled();
      moveAmongSiblings(e.key === 'ArrowUp' ? -1 : 1);
    } else if (e.key === 'ArrowDown' && !e.altKey) {
      handled();
      focusRow(rows[i + 1]);
    } else if (e.key === 'ArrowUp' && !e.altKey) {
      handled();
      focusRow(rows[i - 1]);
    } else if (e.key === 'ArrowRight') {
      handled();
      if (!open) toggle(node.id, true);
      else focusRow(rowOf(row.parentElement?.querySelector('[role="group"] > [role="treeitem"]')));
    } else if (e.key === 'ArrowLeft') {
      handled();
      if (open) toggle(node.id, false);
      else focusRow(rowOf(row.parentElement?.parentElement?.closest('[role="treeitem"]')));
    } else if (e.key === 'F2') {
      handled();
      setRenaming(true);
    } else if (isMod(e) && !e.shiftKey && e.key.toLowerCase() === 'd') {
      handled();
      void cmd.duplicate(node.id, false);
    } else if (isMod(e) && (e.key === 'Delete' || e.key === 'Backspace')) {
      handled();
      // Fokus vorher auf den Nachbarn, der Eintrag verschwindet gleich
      focusRow(rows[i + 1] ?? rows[i - 1]);
      cmd.trashWithUndo(node.id);
    } else if (e.key === 'Enter' && (e.target as HTMLElement) === row) {
      handled();
      router.push(pageHref(ws, node.id));
    }
  };

  return (
    <div
      role="treeitem"
      aria-expanded={open}
      aria-selected={active}
      aria-label={node.title || tc('untitled')}
      data-id={node.id}
    >
      <div
        ref={(el) => {
          drag.setNodeRef(el);
          drop.setNodeRef(el);
          rowRef.current = el;
        }}
        {...drag.listeners}
        {...drag.attributes}
        {...longPress}
        // Tab landet auf dem Titel-Link, nicht zusätzlich auf der Zeile
        tabIndex={-1}
        onKeyDown={(e) => {
          onKeyDown(e);
          if (!e.defaultPrevented) drag.listeners?.onKeyDown?.(e);
        }}
        role="presentation"
        className={cn(
          'group relative flex h-[30px] items-center touch:h-10 touch:select-none touch:[-webkit-touch-callout:none] gap-1 rounded-md pr-1 text-[14px] text-fg-muted transition-colors',
          active ? 'bg-active font-medium text-fg' : 'hover:bg-hover',
          'has-[[data-tree-link]:focus-visible]:ring-2 has-[[data-tree-link]:focus-visible]:ring-accent/60',
          dragId === node.id && 'opacity-40',
          isTarget && target.position === 'inside' && 'bg-accent/15',
        )}
        style={{ paddingLeft: indent }}
        data-testid="tree-item"
        data-title={node.title}
      >
        {isTarget && target.position !== 'inside' && (
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute left-1 right-1 h-[3px] rounded-full bg-accent/70',
              target.position === 'before' ? '-top-[1.5px]' : '-bottom-[1.5px]',
            )}
          />
        )}
        {/* 1.2: Auf Touch-Geräten eigener Pfeil, da das Symbol nicht beim Drüberfahren wechselt */}
        <button
          type="button"
          onClick={() => toggle(node.id)}
          onPointerDown={(e) => e.stopPropagation()}
          aria-hidden
          tabIndex={-1}
          className="-mr-1 hidden size-7 shrink-0 items-center justify-center text-fg-subtle touch:flex"
        >
          <ChevronRight className={cn('size-4 transition-transform', open && 'rotate-90')} />
        </button>
        <button
          type="button"
          onClick={() => toggle(node.id)}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={open ? t('collapse') : t('expand')}
          className="jt-hit relative flex size-[22px] shrink-0 items-center justify-center rounded-[5px] hover:bg-active"
        >
          <span className="group-hover:invisible touch:visible">
            <PageIcon icon={node.icon} />
          </span>
          <ChevronRight
            className={cn(
              'invisible absolute size-4 text-fg-muted transition-transform group-hover:visible touch:invisible',
              open && 'rotate-90',
            )}
          />
        </button>
        {renaming ? (
          <RenameInput initial={node.title} onDone={finishRename} />
        ) : (
          <Link
            href={pageHref(ws, node.id)}
            className="min-w-0 flex-1 truncate rounded-sm py-1 outline-none"
            draggable={false}
            data-tree-link
            // Safari fokussiert Links beim Klicken nicht; die Tasten sollen danach trotzdem greifen
            onClick={(e) => e.currentTarget.focus()}
            onDoubleClick={(e) => {
              e.preventDefault();
              setRenaming(true);
            }}
          >
            {node.title || <span className="text-fg-subtle">{tc('untitled')}</span>}
          </Link>
        )}
        <div
          className="flex items-center opacity-0 group-hover:opacity-100 has-[[data-state=open]]:opacity-100 touch:opacity-100"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <PageItemMenu
            ws={ws}
            node={node}
            open={menuOpen}
            onOpenChange={setMenuOpen}
            onRename={startRename}
          />
          <IconButton
            aria-label={t('addSubpage')}
            onClick={() => {
              toggle(node.id, true);
              openNewPage({ parentId: node.id, parentTitle: node.title });
            }}
          >
            <Plus />
          </IconButton>
        </div>
      </div>
      {open && (
        <div role="group">
          {children.data?.map((c) => (
            <TreeItem key={c.id} node={c} depth={depth + 1} />
          ))}
          {children.data?.length === 0 && (
            <div
              className="flex h-[30px] items-center text-[13px] text-fg-subtle"
              style={{ paddingLeft: indent + 26 }}
            >
              {t('noSubpages')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Eingabefeld zum Umbenennen direkt in der Seitenleiste (Enter speichert, Escape bricht ab). */
export function RenameInput({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (title: string | null) => void;
}) {
  const t = useTranslations('sidebar');
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      defaultValue={initial}
      aria-label={t('rename')}
      maxLength={500}
      className="min-w-0 flex-1 rounded-sm bg-bg px-1 py-0.5 text-[14px] text-fg shadow-[0_0_0_1px_var(--border)] outline-none focus:shadow-[0_0_0_2px_var(--accent)]"
      data-testid="tree-rename"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(e.currentTarget.value);
        if (e.key === 'Escape') finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

/** Phase 10: "Mit mir geteilt" (fremde Seiten mit Freigabe); erscheint nur, wenn es welche gibt. */
export function SharedSection({ title, nodes }: { title: string; nodes: PageTreeNodeDto[] }) {
  const locale = useLocale();
  const { ws } = useTree();
  const pref = useSectionPref('SHARED');
  const [folded, setFolded] = useState(false);
  if (!nodes.length) return null;
  const { visible, hidden } = applySection(nodes, pref, locale);
  return (
    <div className="mt-4" data-testid="section-SHARED">
      <SectionHeader title={title} folded={folded} onFold={() => setFolded((f) => !f)}>
        <SectionMenu id="SHARED" title={title} className="ml-auto" />
      </SectionHeader>
      <div role="tree" aria-label={title} hidden={folded}>
        {visible.map((n) => (
          <TreeItem key={n.id} node={n} depth={0} />
        ))}
      </div>
      {!folded && <SectionMore id="SHARED" ws={ws} title={title} items={nodes} hidden={hidden} />}
    </div>
  );
}
