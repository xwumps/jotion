'use client';

import type { HocuspocusProvider } from '@hocuspocus/provider';
import type { BoardElement } from '@jotion/editor/board';
import { pageIdFromHref } from '@jotion/editor/projection';
import type { PageDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Download, Map as MapIcon, Maximize, Minus, Plus, Redo2, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { isMod, isTyping, useKbd } from '@/lib/keys';
import { pickPage } from '@/lib/quick-search-store';
import { uploadImage } from '@/lib/upload';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
import { BarButton, ContextBar, floating, ToolBar } from './board-bars';
import { BoardTitle } from './board-title';
import {
  cloneElements,
  makeElement,
  newId,
  parseElements,
  type BoardStore,
  type Patch,
} from './board-store';
import { loadStyles, saveStyles, TOOL_KEYS, type Styles, type ToolId } from './board-tools';
import { boardBounds, BoardPicture, ElementView } from './element-view';
import { boardSvg, download, svgToPng } from './export';
import {
  align,
  attachable,
  boxFrom,
  center,
  elementBox,
  grow,
  inBox,
  inSelection,
  lineGeometry,
  overlaps,
  scaleElement,
  snapBox,
  strokeElement,
  topHit,
  unionBox,
  type Alignment,
  type Box,
  type Guide,
  type LineGeometry,
  type Point,
} from './geometry';
import { Minimap } from './minimap';
import { useRemoteUsers, useSendPresence } from './remote';
import { textSize } from './text';
import { TextEditor } from './text-editor';

interface View {
  x: number;
  y: number;
  k: number;
}
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 6;
const NOTE = 200;
const PAGE_CARD = { w: 280, h: 68 };
const CLIPBOARD = 'application/x-jotion-board';
const clampZoom = (k: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));
const round = (n: number) => Math.round(n * 10) / 10;

type Handle = 'nw' | 'ne' | 'sw' | 'se';
type Side = 'n' | 'e' | 's' | 'w';
/** Laufende Geste. Ins Dokument kommt sie erst beim Loslassen (ein Schritt für Rückgängig). */
type Gesture =
  | { type: 'pan'; from: Point; view: View; moved: boolean }
  | {
      type: 'move';
      from: Point;
      ids: string[];
      moved: boolean;
      hit: string;
      wasSelected: boolean;
      box: Box;
      others: Box[];
    }
  | { type: 'marquee'; from: Point; base: Set<string> }
  | { type: 'resize'; handle: Handle; box: Box; elements: BoardElement[] }
  | { type: 'stroke'; pts: number[]; pressure: number; last: Point; time: number }
  | { type: 'erase'; ids: Set<string>; last: Point }
  | { type: 'create'; el: BoardElement; from: Point }
  | { type: 'line'; el: BoardElement; end: 'a' | 'b'; isNew: boolean; side?: Side; moved: boolean };
/** Was davon gerade zu sehen ist */
interface Live {
  overrides?: Map<string, BoardElement>;
  extra?: BoardElement;
  marquee?: Box;
  guides?: Guide[];
  erased?: Set<string>;
  target?: string;
  busy?: boolean;
}
const IDLE: Live = {};
const NONE = new Set<string>();
const VIEW_KEY = (id: string) => `jotion:board-view:${id}`;

export function BoardCanvas({
  page,
  store,
  provider,
  editable,
}: {
  page: PageDto;
  store: BoardStore;
  provider: HocuspocusProvider;
  editable: boolean;
}) {
  const t = useTranslations('boards');
  const kbd = useKbd();
  const router = useRouter();
  const ws = page.workspaceId;
  const root = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const elements = useSyncExternalStore(store.subscribe, store.elements, store.elements);
  const history = useSyncExternalStore(store.subscribe, store.history, store.history);
  const remote = useRemoteUsers(provider);
  const send = useSendPresence(provider);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [tool, setToolState] = useState<ToolId>('select');
  const [styles, setStyles] = useState<Styles>(loadStyles);
  const [selection, setSelection] = useState<Set<string>>(NONE);
  const [live, setLiveState] = useState<Live>(IDLE);
  const [editing, setEditing] = useState<BoardElement | null>(null);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const [map, setMap] = useState(true);
  const [exporting, setExporting] = useState<'png' | 'svg' | null>(null);

  const gesture = useRef<Gesture | null>(null);
  // Beim Loslassen zählt der letzte Stand, auch wenn React ihn noch nicht gezeichnet hat
  const liveNow = useRef<Live>(IDLE);
  const setLive = (next: Live) => {
    liveNow.current = next;
    setLiveState(next);
  };
  const pointers = useRef(new Map<number, Point>());
  const pinch = useRef<{ dist: number; mid: Point; view: View } | null>(null);
  /** Wer mit einem Stift zeichnet, legt die Hand auf: Finger schieben dann nur noch */
  const penSeen = useRef(false);
  const lastTap = useRef({ time: 0, x: 0, y: 0 });
  const cursor = useRef<Point | null>(null);

  const setTool = useCallback((next: ToolId) => {
    setToolState(next);
    if (next !== 'select' && next !== 'hand') setSelection(NONE);
  }, []);
  const setStyle = useCallback((key: keyof Styles, patch: Partial<BoardElement>) => {
    setStyles((old) => {
      const next = { ...old, [key]: { ...old[key], ...patch } };
      saveStyles(next);
      return next;
    });
  }, []);

  // ---------------------------------------------------------------- Anzeige

  /** Elemente samt laufender Geste und dem, was andere gerade verschieben */
  const shown = useMemo(() => {
    const drags = remote.filter((r) => r.drag);
    if (!live.overrides && !live.extra && !drags.length) return elements;
    const out = elements.map((el) => {
      const own = live.overrides?.get(el.id);
      if (own) return own;
      const drag = drags.find((r) => r.drag!.ids.includes(el.id))?.drag;
      return drag ? shift(el, drag.x, drag.y) : el;
    });
    if (live.extra) out.push(live.extra);
    return out;
  }, [elements, live, remote]);
  const lookup = useMemo(() => {
    if (shown === elements) return store.get;
    const byId = new Map(shown.map((e) => [e.id, e]));
    return (id: string) => byId.get(id);
  }, [shown, elements, store]);

  const toWorld = (p: Point): Point => ({ x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k });
  const viewport: Box = {
    ...toWorld({ x: 0, y: 0 }),
    w: size.w / view.k,
    h: size.h / view.k,
  };
  // Nur zeichnen, was (samt Rand) zu sehen ist; der Ausschnitt rückt in großen Schritten nach
  const step = Math.max(200, Math.max(viewport.w, viewport.h) / 2);
  const cullX = Math.floor(viewport.x / step) - 1;
  const cullY = Math.floor(viewport.y / step) - 1;
  const cullW = Math.ceil(viewport.w / step) + 3;
  const cullH = Math.ceil(viewport.h / step) + 3;
  const geometries = useRef(new Map<string, [BoardElement, unknown, unknown, LineGeometry]>());
  const geometry = (el: BoardElement): LineGeometry => {
    const from = el.from && lookup(el.from);
    const to = el.to && lookup(el.to);
    const old = geometries.current.get(el.id);
    if (old && old[0] === el && old[1] === from && old[2] === to) return old[3];
    const g = lineGeometry(el, lookup);
    geometries.current.set(el.id, [el, from, to, g]);
    return g;
  };
  const visible = useMemo(() => {
    const cull = {
      x: cullX * step,
      y: cullY * step,
      w: cullW * step,
      h: cullH * step,
    };
    return shown.filter((el) => overlaps(cull, grow(elementBox(el, lookup), 40)));
  }, [shown, lookup, cullX, cullY, cullW, cullH, step]);

  const selected = useMemo(() => shown.filter((e) => selection.has(e.id)), [shown, selection]);
  const selectionBox = useMemo(
    () => unionBox(selected.map((e) => elementBox(e, lookup))),
    [selected, lookup],
  );

  // Gelöschte (auch von anderen) aus der Auswahl nehmen
  useEffect(() => {
    setSelection((s) => {
      const next = [...s].filter((id) => store.get(id));
      return next.length === s.size ? s : new Set(next);
    });
    setEditing((e) => (e && e.type !== 'text' && !store.get(e.id) ? null : e));
  }, [elements, store]);
  useEffect(() => send({ selection: [...selection].slice(0, 200) }), [selection, send]);
  useEffect(() => {
    if (editable) return;
    setToolState('select');
    setEditing(null);
  }, [editable]);

  // --------------------------------------------------------------- Ausschnitt

  const fit = useCallback(
    (list = store.elements(), max = 1) => {
      const el = root.current;
      const box = boardBounds(list, store.get, 0);
      if (!el || !box)
        return setView({ x: (el?.clientWidth ?? 0) / 2, y: (el?.clientHeight ?? 0) / 2, k: 1 });
      const pad = { x: Math.min(80, el.clientWidth * 0.06), top: 60, bottom: 90 };
      const w = Math.max(50, el.clientWidth - pad.x * 2);
      const h = Math.max(50, el.clientHeight - pad.top - pad.bottom);
      const k = clampZoom(Math.min(w / Math.max(1, box.w), h / Math.max(1, box.h), max));
      setView({
        k,
        x: pad.x + (w - box.w * k) / 2 - box.x * k,
        y: pad.top + (h - box.h * k) / 2 - box.y * k,
      });
    },
    [store],
  );
  const zoomAt = useCallback((factor: number, at?: Point) => {
    setView((v) => {
      const el = root.current!;
      const p = at ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 };
      const k = clampZoom(v.k * factor);
      return { k, x: p.x - ((p.x - v.x) * k) / v.k, y: p.y - ((p.y - v.y) * k) / v.k };
    });
  }, []);

  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Anfang: Suchtreffer (#id), zuletzt gesehener Ausschnitt oder alles
  const ready = useRef(false);
  useEffect(() => {
    if (ready.current) return;
    ready.current = true;
    const target = store.get(decodeURIComponent(window.location.hash.slice(1)));
    if (target) {
      fit([target]);
      setSelection(new Set([target.id]));
      return;
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(VIEW_KEY(page.id)) ?? 'null') as View | null;
      if (saved && [saved.x, saved.y, saved.k].every(Number.isFinite))
        return setView({ ...saved, k: clampZoom(saved.k) });
    } catch {
      /* ohne Speicher: alles zeigen */
    }
    fit();
  }, [fit, page.id, store]);
  useEffect(() => {
    if (!ready.current) return;
    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem(VIEW_KEY(page.id), JSON.stringify(view));
      } catch {
        /* privater Modus */
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [view, page.id]);

  // Mausrad und Trackpad: schieben, mit Strg/⌘ oder zwei Fingern zoomen
  useEffect(() => {
    const el = root.current!;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('[data-board-ui]')) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 400 : 1;
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const d = Math.max(-60, Math.min(60, e.deltaY * unit));
        zoomAt(Math.exp(-d * 0.008), { x: e.clientX - r.left, y: e.clientY - r.top });
        return;
      }
      const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit;
      const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit;
      setView((v) => ({ ...v, x: v.x - dx, y: v.y - dy }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // ------------------------------------------------------------------ Aktionen

  const startEditing = useCallback(
    (el: BoardElement, fresh = false) => {
      if (!['note', 'text', 'shape', 'frame'].includes(el.type)) return;
      // Text eines neuen Elements gehört zum selben Schritt wie das Anlegen
      if (!fresh) store.undo.stopCapturing();
      setSelection(NONE);
      setEditing(el);
    },
    [store],
  );
  const finishEditing = (text: string, byKey: boolean) => {
    const el = editing;
    setEditing(null);
    if (!el) return;
    const inStore = store.get(el.id);
    if (el.type === 'text' && !text.trim()) {
      if (inStore) store.remove([el.id], true);
      return;
    }
    saveText(el, text);
    if (byKey) setSelection(new Set([el.id]));
  };
  /** Neuer Text entsteht erst mit dem ersten Zeichen */
  const saveText = (el: BoardElement, text: string) => {
    const now = store.get(el.id);
    if (!now) {
      if (el.type === 'text' && text.trim())
        store.add([{ ...el, text, ...textSize({ ...el, text }) }]);
      return;
    }
    if (now.text === text) return;
    store.patch(
      new Map([[el.id, { text, ...(el.type === 'text' ? textSize({ ...now, text }) : {}) }]]),
      true,
    );
  };

  const place = (els: BoardElement[]) => {
    store.add(els);
    setSelection(new Set(els.map((e) => e.id)));
    setToolState('select');
  };
  const viewCenter = (): Point => center(viewport);
  const duplicate = () => {
    if (selected.length)
      place(cloneElements(withFrameContent(selected), 24, 24, store.topZ(), store.get));
  };
  const remove = () => {
    store.remove(selection);
    setSelection(NONE);
  };
  const patchSelected = (patch: Partial<BoardElement>) =>
    store.patch(
      new Map(
        selected.map((el) => [
          el.id,
          { ...patch, ...(el.type === 'text' && patch.size ? textSize({ ...el, ...patch }) : {}) },
        ]),
      ),
    );
  const layer = (where: 'front' | 'back') => {
    const top = store.topZ();
    const low = elements.reduce((m, e) => Math.min(m, e.z), 0);
    store.patch(
      new Map(
        selected.map((e, i) => [
          e.id,
          { z: where === 'front' ? top + i + 1 : low - selected.length + i },
        ]),
      ),
    );
  };
  /** Rahmen nehmen beim Verschieben und Kopieren mit, was in ihnen liegt */
  const withFrameContent = (list: BoardElement[]): BoardElement[] => {
    const frames = list.filter((e) => e.type === 'frame');
    if (!frames.length) return list;
    const ids = new Set(list.map((e) => e.id));
    return elements.filter(
      (e) =>
        ids.has(e.id) ||
        (e.type !== 'frame' && frames.some((f) => inBox(f, center(elementBox(e, store.get))))),
    );
  };
  const movePatches = (list: BoardElement[], d: (e: BoardElement) => Point) =>
    new Map<string, Patch>(
      list.map((e) => {
        const { x, y } = d(e);
        const m = shift(e, x, y);
        return [
          e.id,
          {
            x: round(m.x),
            y: round(m.y),
            ...(e.type === 'line' ? { x2: round(m.x2!), y2: round(m.y2!) } : {}),
          },
        ];
      }),
    );
  const alignSelected = (how: Alignment) => {
    const list = selected.filter((e) => e.type !== 'line');
    const moves = align(
      list.map((e) => elementBox(e, store.get)),
      how,
    );
    store.patch(movePatches(list, (e) => moves[list.indexOf(e)]!));
  };

  const addImages = async (files: File[], at: Point) => {
    const pending = toast.loading(t('uploading'));
    try {
      const out: BoardElement[] = [];
      for (const file of files) {
        const f = await uploadImage(ws, file);
        const k = Math.min(1, 480 / Math.max(f.width ?? 320, f.height ?? 240));
        const w = Math.round((f.width ?? 320) * k);
        const h = Math.round((f.height ?? 240) * k);
        const off = out.length * 24;
        out.push(
          makeElement('image', {
            src: f.url,
            w,
            h,
            x: at.x - w / 2 + off,
            y: at.y - h / 2 + off,
            z: store.topZ() + 1 + out.length,
          }),
        );
      }
      toast.dismiss(pending);
      place(out);
    } catch (err) {
      toast.error(errorMessage(err), { id: pending });
    }
  };
  const addPage = (pageId: string, at: Point) =>
    place([
      makeElement('page', {
        pageId,
        ...PAGE_CARD,
        x: at.x - PAGE_CARD.w / 2,
        y: at.y - PAGE_CARD.h / 2,
        z: store.topZ() + 1,
      }),
    ]);
  const insertPage = async () => {
    const id = await pickPage('link');
    if (id) addPage(id, viewCenter());
  };
  /** Eingefügter oder hereingezogener Text: Link auf eine Seite wird eine Karte, sonst ein Zettel */
  const addText = (text: string, at: Point) => {
    const url = text.trim();
    const pageId = pageIdFromHref(
      url.startsWith(window.location.origin) ? url.slice(window.location.origin.length) : url,
    );
    if (pageId) return addPage(pageId, at);
    place([
      makeElement('note', {
        ...styles.note,
        text: text.trim().slice(0, 5000),
        w: NOTE,
        h: NOTE,
        x: at.x - NOTE / 2,
        y: at.y - NOTE / 2,
        z: store.topZ() + 1,
      }),
    ]);
  };

  // ------------------------------------------------------------------- Zeiger

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const begin = (g: Gesture, l: Live = { busy: true }) => {
    gesture.current = g;
    setLive(l);
  };
  const abort = () => {
    gesture.current = null;
    setLive(IDLE);
    setPanning(false);
    send({ drag: null, stroke: null });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    // Menüs hängen im DOM woanders, ihre Ereignisse kommen über React trotzdem hier an
    const over = e.target as Element;
    if (!root.current!.contains(over) || over.closest('[data-board-ui]')) return;
    if (editing) (document.activeElement as HTMLElement | null)?.blur();
    const s = local(e);
    root.current!.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, s);
    if (e.pointerType === 'pen') penSeen.current = true;
    if (pointers.current.size === 2 && e.pointerType === 'touch') {
      // Zweiter Finger: angefangenes verwerfen, ab jetzt schieben und zoomen
      abort();
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      pinch.current = {
        dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        view,
      };
      return;
    }
    if (pointers.current.size > 1) return;
    const p = toWorld(s);
    const touch = e.pointerType === 'touch';
    const tol = (touch ? 14 : 6) / view.k;
    const pan = () => {
      begin({ type: 'pan', from: s, view, moved: false }, IDLE);
      setPanning(true);
    };
    const drawing = tool === 'pen' || tool === 'marker' || tool === 'eraser';
    if (e.button === 1 || space || tool === 'hand' || (touch && penSeen.current && drawing))
      return pan();
    if (e.button !== 0) return;
    if (!editable) return pan();

    const handle = (e.target as Element).closest('[data-handle]')?.getAttribute('data-handle');
    if (handle && selectionBox) {
      const el = selected[0]!;
      if (handle === 'a' || handle === 'b')
        return begin({ type: 'line', el, end: handle, isNew: false, moved: false });
      if (handle.startsWith('add-')) {
        const c = center(el);
        const line = makeElement('line', {
          ...styles.line,
          curve: true,
          from: el.id,
          x: c.x,
          y: c.y,
          x2: p.x,
          y2: p.y,
          z: store.topZ() + 1,
        });
        return begin({
          type: 'line',
          el: line,
          end: 'b',
          isNew: true,
          side: handle.slice(4) as Side,
          moved: false,
        });
      }
      return begin({
        type: 'resize',
        handle: handle as Handle,
        box: selectionBox,
        elements: selected,
      });
    }

    switch (tool) {
      case 'pen':
      case 'marker': {
        const pressure = e.pointerType === 'pen' ? e.pressure : 0.5;
        const pts = [p.x, p.y, pressure];
        return begin(
          { type: 'stroke', pts, pressure, last: s, time: e.timeStamp },
          { busy: true, extra: strokeDraft(pts) },
        );
      }
      case 'eraser': {
        const g: Gesture = { type: 'erase', ids: new Set(), last: p };
        eraseAt(g, p, p);
        return begin(g, { busy: true, erased: new Set(g.ids) });
      }
      case 'note': {
        const el = makeElement('note', {
          ...styles.note,
          x: round(p.x - NOTE / 2),
          y: round(p.y - NOTE / 2),
          w: NOTE,
          h: NOTE,
          z: store.topZ() + 1,
        });
        return begin({ type: 'create', el, from: p }, { busy: true, extra: el });
      }
      case 'text': {
        const el = makeElement('text', {
          ...styles.text,
          x: round(p.x),
          y: round(p.y - 12),
          z: store.topZ() + 1,
        });
        return begin({ type: 'create', el, from: p });
      }
      case 'shape':
      case 'frame': {
        const el = makeElement(tool, {
          ...(tool === 'shape' ? styles.shape : {}),
          x: p.x,
          y: p.y,
          z: store.topZ() + 1,
        });
        return begin({ type: 'create', el, from: p });
      }
      case 'line': {
        const from = topHit(shown, p, tol, lookup, attachable);
        const el = makeElement('line', {
          ...styles.line,
          x: p.x,
          y: p.y,
          x2: p.x,
          y2: p.y,
          from: from?.id,
          z: store.topZ() + 1,
        });
        return begin({ type: 'line', el, end: 'b', isNew: true, moved: false });
      }
    }

    const hit = topHit(shown, p, tol, lookup);
    if (!hit) {
      if (touch) return pan();
      const base = e.shiftKey ? selection : NONE;
      if (!e.shiftKey) setSelection(NONE);
      return begin({ type: 'marquee', from: p, base });
    }
    const wasSelected = selection.has(hit.id);
    let ids = selection;
    if (e.shiftKey) {
      ids = new Set(selection);
      if (wasSelected) ids.delete(hit.id);
      else ids.add(hit.id);
      setSelection(ids);
      if (wasSelected) return;
    } else if (!wasSelected) {
      ids = new Set([hit.id]);
      setSelection(ids);
    }
    let moving = withFrameContent(elements.filter((el) => ids.has(el.id)));
    if (e.altKey) {
      // Alt: eine Kopie ziehen
      const copies = cloneElements(moving, 0, 0, store.topZ(), store.get);
      store.add(copies);
      setSelection(new Set(copies.map((c) => c.id)));
      moving = copies;
    }
    const inMove = new Set(moving.map((el) => el.id));
    const box = unionBox(moving.map((el) => elementBox(el, lookup)));
    if (!box) return;
    begin(
      {
        type: 'move',
        from: p,
        ids: [...inMove],
        moved: false,
        hit: hit.id,
        wasSelected: wasSelected && selection.size === 1,
        box,
        others: visible
          .filter((el) => !inMove.has(el.id) && el.type !== 'line' && el.type !== 'pen')
          .slice(0, 300),
      },
      IDLE,
    );
  };

  const strokeDraft = (pts: number[]): BoardElement => {
    const marker = tool === 'marker';
    const style = styles[marker ? 'marker' : 'pen'];
    return makeElement('pen', {
      id: 'draft',
      color: style.color,
      size: style.size,
      marker: marker || undefined,
      z: Infinity,
      ...strokeElement(pts, 0),
    });
  };
  const eraseAt = (g: Extract<Gesture, { type: 'erase' }>, a: Point, b: Point) => {
    const steps = Math.max(1, Math.ceil((Math.hypot(b.x - a.x, b.y - a.y) * view.k) / 6));
    for (let i = 0; i <= steps; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps };
      const hit = topHit(shown, p, 7 / view.k, lookup, (el) => !g.ids.has(el.id));
      if (hit) g.ids.add(hit.id);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = local(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, s);
    if (pinch.current) {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      const { dist, mid, view: v } = pinch.current;
      const now = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = clampZoom((v.k * Math.hypot(a.x - b.x, a.y - b.y)) / dist);
      setView({
        k,
        x: now.x - ((mid.x - v.x) * k) / v.k,
        y: now.y - ((mid.y - v.y) * k) / v.k,
      });
      return;
    }
    const p = toWorld(s);
    cursor.current = p;
    if (e.pointerType !== 'touch') send({ cursor: { x: round(p.x), y: round(p.y) } });
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    const slack = (e.pointerType === 'touch' ? 8 : 3) / view.k;
    switch (g.type) {
      case 'pan': {
        const dx = s.x - g.from.x;
        const dy = s.y - g.from.y;
        if (Math.hypot(dx, dy) > 4) g.moved = true;
        if (g.moved) setView({ ...g.view, x: g.view.x + dx, y: g.view.y + dy });
        return;
      }
      case 'stroke': {
        const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const ev of events.length ? events : [e.nativeEvent]) {
          const q = local(ev);
          const d = Math.hypot(q.x - g.last.x, q.y - g.last.y);
          if (d < 1) continue;
          // Ohne Drucksensor bestimmt das Tempo die Breite: schnell wird dünner
          const speed = d / Math.max(1, ev.timeStamp - g.time);
          const target =
            ev.pointerType === 'pen' ? ev.pressure : Math.max(0.2, 0.62 - speed * 0.12);
          g.pressure += (target - g.pressure) * 0.3;
          g.time = ev.timeStamp;
          g.last = q;
          const w = toWorld(q);
          // Zittern glätten: der Strich läuft dem Zeiger leicht nach
          const n = g.pts.length;
          g.pts.push(
            g.pts[n - 3]! + (w.x - g.pts[n - 3]!) * 0.6,
            g.pts[n - 2]! + (w.y - g.pts[n - 2]!) * 0.6,
            g.pressure,
          );
        }
        if (e.shiftKey) g.pts = [...g.pts.slice(0, 3), p.x, p.y, 0.5];
        const extra = strokeDraft(g.pts);
        setLive({ busy: true, extra });
        const { color, size: width, marker } = extra;
        send({ stroke: { color, size: width, marker, pts: g.pts.slice(-1500).map(round) } });
        return;
      }
      case 'erase':
        eraseAt(g, g.last, p);
        g.last = p;
        return setLive({ busy: true, erased: new Set(g.ids) });
      case 'marquee': {
        const box = boxFrom(g.from, p);
        setLive({ busy: true, marquee: box });
        const hits = elements.filter((el) => inSelection(el, box, store.get)).map((el) => el.id);
        return setSelection(new Set([...g.base, ...hits]));
      }
      case 'move': {
        let dx = p.x - g.from.x;
        let dy = p.y - g.from.y;
        if (!g.moved && Math.hypot(dx, dy) < slack) return;
        g.moved = true;
        if (e.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        let guides: Guide[] = [];
        if (!e.ctrlKey && !e.metaKey) {
          const snap = snapBox(
            { ...g.box, x: g.box.x + dx, y: g.box.y + dy },
            g.others,
            6 / view.k,
          );
          dx += snap.d.x;
          dy += snap.d.y;
          guides = snap.guides;
        }
        const overrides = new Map<string, BoardElement>();
        for (const id of g.ids) {
          const el = store.get(id);
          if (el) overrides.set(id, shift(el, dx, dy));
        }
        send({ drag: { x: round(dx), y: round(dy), ids: g.ids.slice(0, 500) } });
        return setLive({ busy: true, overrides, guides });
      }
      case 'resize': {
        const to = resizeBox(g.box, g.handle, p, keepsRatio(g.elements) !== e.shiftKey);
        const overrides = new Map(
          g.elements.map((el) => {
            const next = { ...el, ...scaleElement(el, g.box, to) };
            if (el.type === 'text') Object.assign(next, textSize(next));
            return [el.id, next] as const;
          }),
        );
        return setLive({ busy: true, overrides });
      }
      case 'create': {
        if (g.el.type === 'note' || g.el.type === 'text') {
          g.el = shift(g.el, p.x - g.from.x, p.y - g.from.y);
          g.from = p;
        } else {
          const to = e.shiftKey
            ? {
                x: g.from.x + Math.sign(p.x - g.from.x) * Math.abs(p.y - g.from.y),
                y: p.y,
              }
            : p;
          g.el = { ...g.el, ...boxFrom(g.from, to) };
        }
        return setLive({ busy: true, extra: g.el.type === 'text' ? undefined : g.el });
      }
      case 'line': {
        if (!g.moved && g.isNew) {
          const start = g.side ? 6 / view.k : slack;
          if (Math.hypot(p.x - (g.el.x2 ?? 0), p.y - (g.el.y2 ?? 0)) < start) return;
        }
        g.moved = true;
        const other = g.end === 'a' ? g.el.to : g.el.from;
        const target = topHit(
          elements,
          p,
          8 / view.k,
          store.get,
          (el) => attachable(el) && el.id !== other,
        );
        const next: BoardElement =
          g.end === 'a'
            ? { ...g.el, x: p.x, y: p.y, from: target?.id }
            : { ...g.el, x2: p.x, y2: p.y, to: target?.id };
        g.el = next;
        return setLive({
          busy: true,
          target: target?.id,
          ...(g.isNew ? { extra: next } : { overrides: new Map([[next.id, next]]) }),
        });
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (pinch.current) {
      if (!pointers.current.size) pinch.current = null;
      return;
    }
    const g = gesture.current;
    if (!g) return;
    const s = local(e);
    const p = toWorld(s);
    const overrides = liveNow.current.overrides;
    abort();
    const now = Date.now();
    const tap = lastTap.current;
    const double = now - tap.time < 350 && Math.hypot(tap.x - s.x, tap.y - s.y) < 24;
    lastTap.current = { time: now, ...s };

    switch (g.type) {
      case 'pan': {
        if (g.moved || e.button === 1 || space || tool === 'hand') return;
        // Antippen ohne Schieben: im Lesemodus Seitenkarten öffnen, sonst Auswahl aufheben
        const hit = topHit(shown, p, 6 / view.k, lookup);
        if (!editable && hit?.type === 'page') return router.push(pageHref(ws, hit.pageId!));
        setSelection(NONE);
        if (double && editable && tool === 'select') return newText(p);
        return;
      }
      case 'marquee':
        if (double && Math.hypot(p.x - g.from.x, p.y - g.from.y) * view.k < 4) newText(p);
        return;
      case 'stroke': {
        const marker = tool === 'marker';
        const style = styles[marker ? 'marker' : 'pen'];
        store.add([
          makeElement('pen', {
            color: style.color,
            size: style.size,
            marker: marker || undefined,
            ...strokeElement(g.pts, 0.4 / view.k),
            z: store.topZ() + 1,
          }),
        ]);
        return;
      }
      case 'erase':
        return store.remove(g.ids);
      case 'move': {
        if (!g.moved) {
          const el = store.get(g.hit);
          if (!el) return;
          if (double && el.type === 'page') return router.push(pageHref(ws, el.pageId!));
          if (double) return startEditing(el);
          if (g.wasSelected || e.shiftKey) return;
          return setSelection(new Set([g.hit]));
        }
        const first = overrides && overrides.values().next().value;
        const before = first && store.get(first.id);
        if (!first || !before) return;
        const d = { x: first.x - before.x, y: first.y - before.y };
        return store.patch(
          movePatches(
            g.ids.map((id) => store.get(id)).filter((el): el is BoardElement => !!el),
            () => d,
          ),
        );
      }
      case 'resize': {
        if (!overrides) return;
        return store.patch(
          new Map(
            [...overrides].map(([id, el]) => [
              id,
              {
                x: round(el.x),
                y: round(el.y),
                ...(el.type === 'line'
                  ? { x2: round(el.x2!), y2: round(el.y2!) }
                  : { w: round(el.w), h: round(el.h) }),
                ...(el.pts ? { pts: el.pts.map((v, i) => (i % 3 === 2 ? v : round(v))) } : {}),
                ...(el.wrap ? { wrap: true } : {}),
              },
            ]),
          ),
        );
      }
      case 'create': {
        const { el } = g;
        setToolState('select');
        if (el.type === 'text') return startEditing(el);
        if (el.type === 'note') {
          store.add([el]);
          return startEditing(el, true);
        }
        const small = el.w < 12 || el.h < 12;
        const def = el.type === 'frame' ? { w: 640, h: 420 } : { w: 180, h: 110 };
        const final = {
          ...el,
          ...(small ? { x: g.from.x - def.w / 2, y: g.from.y - def.h / 2, ...def } : {}),
        };
        for (const k of ['x', 'y', 'w', 'h'] as const) final[k] = round(final[k]);
        store.add([final]);
        return setSelection(new Set([final.id]));
      }
      case 'line': {
        if (!g.moved) {
          if (g.side) return addSibling(g.side);
          return;
        }
        const el = g.el;
        for (const k of ['x', 'y', 'x2', 'y2'] as const) el[k] = round(el[k] ?? 0);
        if (g.isNew) store.add([el]);
        else
          store.patch(
            new Map([
              [el.id, { x: el.x, y: el.y, x2: el.x2, y2: el.y2, from: el.from, to: el.to }],
            ]),
          );
        setToolState('select');
        return setSelection(new Set([el.id]));
      }
    }
  };

  const newText = (p: Point) =>
    startEditing(
      makeElement('text', {
        ...styles.text,
        x: round(p.x),
        y: round(p.y - 12),
        z: store.topZ() + 1,
      }),
    );
  /** Klick auf einen der Punkte neben einem Element: verbundenes Element gleicher Art daneben */
  const addSibling = (side: Side) => {
    const el = selected[0];
    if (!el) return;
    const like = el.type === 'note' || el.type === 'shape';
    const w = like ? el.w : NOTE;
    const h = like ? el.h : NOTE;
    const gap = 90;
    const c = center(el);
    let x = side === 'e' ? el.x + el.w + gap : side === 'w' ? el.x - gap - w : c.x - w / 2;
    let y = side === 's' ? el.y + el.h + gap : side === 'n' ? el.y - gap - h : c.y - h / 2;
    // Platz suchen, falls dort schon etwas liegt
    for (let i = 1; i < 40; i++) {
      const box = { x, y, w, h };
      if (!elements.some((o) => attachable(o) && overlaps(box, grow(o, -2)))) break;
      const off = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
      if (side === 'e' || side === 'w') y = c.y - h / 2 + off * (h + 24);
      else x = c.x - w / 2 + off * (w + 24);
    }
    const next: BoardElement = {
      ...makeElement(like ? el.type : 'note', like ? el : styles.note),
      id: newId(),
      text: '',
      x: round(x),
      y: round(y),
      w,
      h,
      z: store.topZ() + 1,
    };
    const line = makeElement('line', {
      ...styles.line,
      curve: true,
      from: el.id,
      to: next.id,
      x: c.x,
      y: c.y,
      x2: x + w / 2,
      y2: y + h / 2,
      z: next.z + 1,
    });
    store.add([next, line]);
    startEditing(next, true);
  };

  // ------------------------------------------------- Tastatur, Zwischenablage

  const openSelected = () => {
    const one = selected.length === 1 ? selected[0]! : null;
    if (one?.type === 'page') router.push(pageHref(ws, one.pageId!));
    else if (one) startEditing(one);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.defaultPrevented || isTyping(e.target)) return;
    if (document.querySelector('[role="dialog"], [role="menu"]')) return;
    const key = e.key.toLowerCase();
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    if (e.code === 'Space') {
      const target = e.target as HTMLElement;
      if (target.closest('button, a')) return;
      return run(() => setSpace(true));
    }
    if (isMod(e)) {
      if (e.altKey) return;
      if (key === '0' && !e.shiftKey) return run(() => zoomAt(1 / view.k));
      if (key === '+' || key === '=') return run(() => zoomAt(1.25));
      if (key === '-') return run(() => zoomAt(0.8));
      if (key === 'a' && !e.shiftKey)
        return run(() => setSelection(new Set(elements.map((el) => el.id))));
      if (!editable) return;
      if (key === 'z') return run(() => (e.shiftKey ? store.undo.redo() : store.undo.undo()));
      if (key === 'y') return run(() => store.undo.redo());
      if (key === 'd' && !e.shiftKey) return run(duplicate);
      return;
    }
    if (e.altKey) return;
    if (e.shiftKey && e.code === 'Digit1') return run(() => fit());
    if (e.shiftKey && e.code === 'Digit2') return run(() => selected.length && fit(selected));
    if (key === 'escape') {
      abort();
      setToolState('select');
      return setSelection(NONE);
    }
    if (!editable) return;
    if ((key === 'delete' || key === 'backspace') && selection.size) return run(remove);
    if (key === 'enter' && selected.length && !(e.target as HTMLElement).closest('button, a'))
      return run(openSelected);
    if (key === ']' && selected.length) return run(() => layer('front'));
    if (key === '[' && selected.length) return run(() => layer('back'));
    if (key.startsWith('arrow') && selected.length) {
      const d = e.shiftKey ? 10 : 1;
      const move = {
        x: key === 'arrowleft' ? -d : key === 'arrowright' ? d : 0,
        y: key === 'arrowup' ? -d : key === 'arrowdown' ? d : 0,
      };
      return run(() =>
        store.patch(
          movePatches(withFrameContent(selected), () => move),
          e.repeat,
        ),
      );
    }
    const choice = !e.shiftKey && TOOL_KEYS[key];
    if (choice)
      run(() => {
        if (choice.style && choice.tool in styles)
          setStyle(choice.tool as keyof Styles, choice.style);
        setTool(choice.tool);
      });
  };
  const copy = (e: ClipboardEvent, cut: boolean) => {
    if (isTyping(e.target) || !selected.length || window.getSelection()?.toString()) return;
    const list = withFrameContent(selected);
    e.clipboardData?.setData(CLIPBOARD, JSON.stringify(list));
    e.clipboardData?.setData(
      'text/plain',
      list
        .map((el) => el.text)
        .filter(Boolean)
        .join('\n'),
    );
    e.preventDefault();
    if (cut && editable) remove();
  };
  const paste = (e: ClipboardEvent) => {
    if (!editable || isTyping(e.target) || document.querySelector('[role="dialog"]')) return;
    const data = e.clipboardData;
    if (!data) return;
    const at = cursor.current && inBox(viewport, cursor.current) ? cursor.current : viewCenter();
    const own = data.getData(CLIPBOARD);
    const images = [...data.files].filter((f) => f.type.startsWith('image/'));
    if (own) {
      e.preventDefault();
      const list = parseClipboard(own);
      const box = unionBox(list.map((el) => elementBox(el, (id) => list.find((o) => o.id === id))));
      if (!box) return;
      const c = center(box);
      place(
        cloneElements(list, at.x - c.x, at.y - c.y, store.topZ(), (id) =>
          list.find((o) => o.id === id),
        ),
      );
    } else if (images.length) {
      e.preventDefault();
      void addImages(images, at);
    } else {
      const text = data.getData('text/plain');
      if (!text.trim()) return;
      e.preventDefault();
      addText(text, at);
    }
  };
  const handlers = useRef({ keys, copy, paste });
  handlers.current = { keys, copy, paste };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => handlers.current.keys(e);
    const onUp = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false);
    const onBlur = () => setSpace(false);
    const onCopy = (e: ClipboardEvent) => handlers.current.copy(e, false);
    const onCut = (e: ClipboardEvent) => handlers.current.copy(e, true);
    const onPaste = (e: ClipboardEvent) => handlers.current.paste(e);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
    };
  }, []);

  // ------------------------------------------------------------------- Export

  const picture = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!exporting) return;
    const name = (page.title || t('untitled')).replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
    void (async () => {
      try {
        const svg = await boardSvg(picture);
        if (!svg) return;
        const blob =
          exporting === 'svg' ? new Blob([svg], { type: 'image/svg+xml' }) : await svgToPng(svg);
        if (!blob) throw new Error(t('exportFailed'));
        download(blob, `${name}.${exporting}`);
      } catch {
        toast.error(t('exportFailed'));
      } finally {
        setExporting(null);
      }
    })();
  }, [exporting, page.title, t]);

  // ---------------------------------------------------------------- Ausgabe

  const screen = (b: Box): Box => ({
    x: b.x * view.k + view.x,
    y: b.y * view.k + view.y,
    w: b.w * view.k,
    h: b.h * view.k,
  });
  const box = selectionBox && screen(selectionBox);
  const one = selected.length === 1 ? selected[0]! : null;
  const target = live.target ? lookup(live.target) : undefined;
  const dots =
    24 * Math.max(0.25, view.k < 0.4 ? view.k * 4 : view.k < 0.8 ? view.k * 1.6 : view.k);
  const pointer =
    panning || space || tool === 'hand' || !editable
      ? panning
        ? 'grabbing'
        : 'grab'
      : tool === 'select'
        ? 'default'
        : tool === 'text'
          ? 'text'
          : 'crosshair';
  const showContext = editable && box && !live.busy && !editing && tool === 'select';

  return (
    <div
      ref={root}
      className="jt-board relative min-h-0 flex-1 overflow-hidden outline-none"
      style={{
        cursor: pointer,
        backgroundImage: 'radial-gradient(circle, var(--board-dot) 1px, transparent 1.4px)',
        backgroundSize: `${dots}px ${dots}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => {
        pointers.current.delete(e.pointerId);
        if (!pointers.current.size) pinch.current = null;
        abort();
      }}
      onPointerLeave={() => !gesture.current && send({ cursor: null })}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => editable && e.preventDefault()}
      onDrop={(e) => {
        if (!editable) return;
        e.preventDefault();
        const at = toWorld(local(e));
        const images = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
        if (images.length) return void addImages(images, at);
        const text =
          e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
        if (text.trim()) addText(text, at);
      }}
      data-testid="board"
      data-count={elements.length}
      data-zoom={view.k.toFixed(3)}
    >
      <svg className="absolute inset-0 size-full" aria-label={t('canvas')} role="img">
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <Layer
            elements={visible}
            lines={visible.map((el) => (el.type === 'line' ? geometry(el) : undefined))}
            tiny={view.k < 0.18}
            editing={editing?.id}
            erased={live.erased}
          />
          {remote.map(
            (r) =>
              r.stroke && (
                <ElementView
                  key={r.clientId}
                  el={makeElement('pen', { ...r.stroke, id: `remote-${r.clientId}` })}
                />
              ),
          )}
        </g>
        {remote.map((r) =>
          r.selection?.map((id) => {
            const el = lookup(id);
            if (!el) return null;
            const b = grow(screen(elementBox(el, lookup)), 3);
            return (
              <rect
                key={`${r.clientId}-${id}`}
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={6}
                fill="none"
                stroke={r.color}
                strokeWidth={1.5}
              />
            );
          }),
        )}
        {target && <Outline box={grow(screen(target), 4)} strong />}
        {editable &&
          selected.length > 1 &&
          selected.length < 300 &&
          selected.map((el) => <Outline key={el.id} box={screen(elementBox(el, lookup))} thin />)}
        {box && one?.type !== 'line' && (
          <Selection
            box={box}
            handles={editable && !live.busy}
            connect={!!one && editable && !live.busy && attachable(one)}
          />
        )}
        {one?.type === 'line' && editable && <LineHandles g={geometry(one)} view={view} />}
        {live.guides?.map((g, i) => {
          const a = screen(
            g.axis === 'x'
              ? { x: g.at, y: g.from, w: 0, h: g.to - g.from }
              : { x: g.from, y: g.at, w: g.to - g.from, h: 0 },
          );
          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={a.x + a.w}
              y2={a.y + a.h}
              stroke="var(--c-pink)"
              strokeWidth={1}
            />
          );
        })}
        {live.marquee && <Marquee box={screen(live.marquee)} />}
      </svg>

      {editing && (
        <TextEditor
          key={editing.id}
          el={store.get(editing.id) ? { ...store.get(editing.id)!, text: editing.text } : editing}
          view={view}
          onSave={(text) => saveText(editing, text)}
          onDone={finishEditing}
        />
      )}
      {remote.map(
        (r) =>
          r.cursor && (
            <div
              key={r.clientId}
              className="pointer-events-none absolute left-0 top-0 z-[2] transition-transform duration-75 ease-linear"
              style={{
                transform: `translate(${r.cursor.x * view.k + view.x}px, ${r.cursor.y * view.k + view.y}px)`,
              }}
              data-testid="board-cursor"
              data-name={r.name}
            >
              <svg width="18" height="20" viewBox="0 0 18 20" aria-hidden>
                <path
                  d="M1 1l5.5 16 3-6.2L16 8z"
                  fill={r.color}
                  stroke="#fff"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                className="absolute left-3.5 top-4 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium text-white"
                style={{ background: r.color }}
              >
                {r.name}
              </span>
            </div>
          ),
      )}

      <div data-board-ui className="cursor-default">
        {elements.length === 0 && !editing && !live.busy && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 px-6 pb-16 text-center">
            <p className="text-[17px] font-medium text-fg-muted">{t('emptyBoard')}</p>
            {editable && <p className="text-[14px] text-fg-subtle">{t('emptyHint')}</p>}
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start justify-between">
          <div className={cn(floating, 'flex min-w-0 items-center rounded-xl p-1')}>
            <BoardTitle page={page} editable={editable} />
            {editable && (
              <>
                <BarButton
                  label={t('undo')}
                  shortcut={kbd('Mod+Z')}
                  side="bottom"
                  className="size-8 rounded-lg"
                  disabled={!(history & 1)}
                  onClick={() => store.undo.undo()}
                  data-testid="board-undo"
                >
                  <Undo2 />
                </BarButton>
                <BarButton
                  label={t('redo')}
                  shortcut={kbd('Mod+Shift+Z')}
                  side="bottom"
                  className="size-8 rounded-lg"
                  disabled={!(history & 2)}
                  onClick={() => store.undo.redo()}
                  data-testid="board-redo"
                >
                  <Redo2 />
                </BarButton>
              </>
            )}
          </div>
          <div className={cn(floating, 'flex shrink-0 rounded-xl p-1')}>
            <BarButton
              label={t('fit')}
              shortcut={kbd('Shift+1')}
              side="bottom"
              className="size-8 rounded-lg lg:hidden"
              onClick={() => fit()}
            >
              <Maximize />
            </BarButton>
            <Menu>
              <MenuTrigger asChild>
                <button
                  type="button"
                  aria-label={t('export')}
                  title={t('export')}
                  disabled={!elements.length || !!exporting}
                  className="flex size-8 items-center justify-center rounded-lg text-fg-muted hover:bg-hover hover:text-fg disabled:opacity-35"
                  data-testid="board-export"
                >
                  <Download className="size-[18px]" />
                </button>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onSelect={() => setExporting('png')} data-testid="board-export-png">
                  {t('exportPng')}
                </MenuItem>
                <MenuItem onSelect={() => setExporting('svg')} data-testid="board-export-svg">
                  {t('exportSvg')}
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </div>
        {showContext && (
          <ContextPosition box={box} size={size}>
            <ContextBar
              selected={selected}
              onPatch={patchSelected}
              onEdit={openSelected}
              onAlign={alignSelected}
              onLayer={layer}
              onDuplicate={duplicate}
              onDelete={remove}
              onOpenPage={(id) => router.push(pageHref(ws, id))}
            />
          </ContextPosition>
        )}
        {editable && (
          <ToolBar
            tool={tool}
            styles={styles}
            onTool={setTool}
            onStyle={setStyle}
            onImage={() => fileInput.current?.click()}
            onPage={() => void insertPage()}
          />
        )}
        <div
          className={cn(
            floating,
            'absolute bottom-3 right-3 z-10 hidden overflow-hidden rounded-xl lg:block',
          )}
        >
          {map && elements.length > 0 && size.w > 0 && (
            <Minimap
              elements={elements}
              get={store.get}
              visible={viewport}
              onJump={(c) =>
                setView((v) => ({
                  ...v,
                  x: size.w / 2 - c.x * v.k,
                  y: size.h / 2 - c.y * v.k,
                }))
              }
            />
          )}
          <div className="flex items-center justify-between p-1">
            <BarButton
              label={t('zoomOut')}
              className="size-7 rounded-lg"
              onClick={() => zoomAt(0.8)}
            >
              <Minus />
            </BarButton>
            <button
              type="button"
              onClick={() => zoomAt(1 / view.k)}
              title={t('zoomReset')}
              className="h-7 min-w-12 rounded-lg px-1 text-[12px] tabular-nums text-fg-muted hover:bg-hover"
              data-testid="board-zoom"
            >
              {Math.round(view.k * 100)} %
            </button>
            <BarButton
              label={t('zoomIn')}
              className="size-7 rounded-lg"
              onClick={() => zoomAt(1.25)}
            >
              <Plus />
            </BarButton>
            <BarButton
              label={t('fit')}
              shortcut={kbd('Shift+1')}
              className="size-7 rounded-lg"
              onClick={() => fit()}
              data-testid="board-fit"
            >
              <Maximize />
            </BarButton>
            <BarButton
              label={t('minimap')}
              className={cn('size-7 rounded-lg', map && 'text-accent')}
              onClick={() => setMap(!map)}
            >
              <MapIcon />
            </BarButton>
          </div>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) void addImages(files, viewCenter());
          }}
          data-testid="board-file"
        />
      </div>
      {exporting && (
        <div ref={picture} hidden>
          <BoardPicture elements={elements} />
        </div>
      )}
    </div>
  );
}

/** Alle sichtbaren Elemente; unveränderte überspringt React dank memo */
const Layer = memo(
  function Layer({
    elements,
    lines,
    tiny,
    editing,
    erased,
  }: {
    elements: BoardElement[];
    lines: (LineGeometry | undefined)[];
    tiny: boolean;
    editing?: string;
    erased?: Set<string>;
  }) {
    return elements.map((el, i) => (
      <ElementView
        key={el.id}
        el={el}
        line={lines[i]}
        tiny={tiny}
        editing={editing === el.id}
        faded={erased?.has(el.id)}
      />
    ));
  },
  // `lines` folgt immer aus den Elementen
  (a, b) =>
    a.elements === b.elements &&
    a.tiny === b.tiny &&
    a.editing === b.editing &&
    a.erased === b.erased,
);

const HANDLES: [Handle, 0 | 1, 0 | 1][] = [
  ['nw', 0, 0],
  ['ne', 1, 0],
  ['sw', 0, 1],
  ['se', 1, 1],
];
const SIDES: [Side, number, number][] = [
  ['n', 0.5, 0],
  ['e', 1, 0.5],
  ['s', 0.5, 1],
  ['w', 0, 0.5],
];

function Outline({ box, strong, thin }: { box: Box; strong?: boolean; thin?: boolean }) {
  return (
    <rect
      x={box.x}
      y={box.y}
      width={box.w}
      height={box.h}
      rx={strong ? 8 : 0}
      fill="none"
      stroke="var(--accent)"
      strokeWidth={strong ? 2.5 : 1}
      opacity={thin ? 0.45 : 1}
    />
  );
}

function Marquee({ box }: { box: Box }) {
  return (
    <rect
      x={box.x}
      y={box.y}
      width={box.w}
      height={box.h}
      rx={2}
      fill="var(--accent)"
      fillOpacity={0.08}
      stroke="var(--accent)"
    />
  );
}

function Selection({ box, handles, connect }: { box: Box; handles: boolean; connect: boolean }) {
  const b = grow(box, 5);
  return (
    <g data-testid="board-selection">
      <rect
        x={b.x}
        y={b.y}
        width={b.w}
        height={b.h}
        rx={4}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={1.5}
      />
      {connect &&
        SIDES.map(([side, fx, fy]) => {
          const x = b.x + b.w * fx + (side === 'e' ? 20 : side === 'w' ? -20 : 0);
          const y = b.y + b.h * fy + (side === 's' ? 20 : side === 'n' ? -20 : 0);
          return (
            <g
              key={side}
              data-handle={`add-${side}`}
              data-testid={`board-add-${side}`}
              className="cursor-pointer opacity-60 transition-opacity hover:opacity-100"
            >
              <circle cx={x} cy={y} r={14} fill="transparent" />
              <circle cx={x} cy={y} r={8} fill="var(--accent)" />
              <path
                d={`M${x - 3.5} ${y}h7M${x} ${y - 3.5}v7`}
                stroke="#fff"
                strokeWidth={1.8}
                strokeLinecap="round"
              />
            </g>
          );
        })}
      {handles &&
        HANDLES.map(([id, fx, fy]) => (
          <g
            key={id}
            data-handle={id}
            style={{ cursor: id === 'nw' || id === 'se' ? 'nwse-resize' : 'nesw-resize' }}
          >
            <circle cx={b.x + b.w * fx} cy={b.y + b.h * fy} r={12} fill="transparent" />
            <rect
              x={b.x + b.w * fx - 4.5}
              y={b.y + b.h * fy - 4.5}
              width={9}
              height={9}
              rx={2.5}
              fill="var(--bg-elevated)"
              stroke="var(--accent)"
              strokeWidth={1.5}
              data-testid={`board-handle-${id}`}
            />
          </g>
        ))}
    </g>
  );
}

function LineHandles({ g, view }: { g: LineGeometry; view: View }) {
  return (['a', 'b'] as const).map((end) => {
    const x = g[end].x * view.k + view.x;
    const y = g[end].y * view.k + view.y;
    return (
      <g key={end} data-handle={end} style={{ cursor: 'move' }}>
        <circle cx={x} cy={y} r={13} fill="transparent" />
        <circle
          cx={x}
          cy={y}
          r={5.5}
          fill="var(--bg-elevated)"
          stroke="var(--accent)"
          strokeWidth={2}
        />
      </g>
    );
  });
}

/** Leiste über der Auswahl, immer ganz im Bild; ist oben kein Platz, darunter */
function ContextPosition({
  box,
  size,
  children,
}: {
  box: Box;
  size: { w: number; h: number };
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- die Breite hängt vom Inhalt ab
  useLayoutEffect(() => setW(ref.current?.offsetWidth ?? 0));
  const above = box.y - 84;
  const below = box.y + box.h + 40;
  const y = above >= 8 ? above : below <= size.h - 120 ? below : 56;
  const x = Math.min(Math.max(8, box.x + box.w / 2 - w / 2), Math.max(8, size.w - w - 8));
  return (
    <div
      ref={ref}
      className="absolute left-0 top-0 z-10 w-max max-w-[calc(100%-16px)] overflow-x-auto rounded-xl p-px"
      style={{ transform: `translate(${x}px, ${y}px)`, visibility: w ? undefined : 'hidden' }}
    >
      {children}
    </div>
  );
}

// -------------------------------------------------------------------- Helfer

function shift(el: BoardElement, dx: number, dy: number): BoardElement {
  const out = { ...el, x: el.x + dx, y: el.y + dy };
  if (el.type === 'line') {
    out.x2 = (el.x2 ?? el.x) + dx;
    out.y2 = (el.y2 ?? el.y) + dy;
  }
  return out;
}

/** Zettel und Bilder behalten ihr Seitenverhältnis, ebenso mehrere auf einmal */
const keepsRatio = (list: BoardElement[]) =>
  list.length > 1 || ['note', 'image', 'pen'].includes(list[0]?.type ?? '');

function resizeBox(from: Box, handle: Handle, p: Point, ratio: boolean): Box {
  const left = handle === 'nw' || handle === 'sw';
  const top = handle === 'nw' || handle === 'ne';
  const fx = left ? from.x + from.w : from.x;
  const fy = top ? from.y + from.h : from.y;
  const min = 20;
  let w = Math.max(min, left ? fx - p.x : p.x - fx);
  let h = Math.max(min, top ? fy - p.y : p.y - fy);
  if (ratio && from.w && from.h) {
    const k = Math.max(w / from.w, h / from.h, min / Math.max(from.w, from.h));
    w = from.w * k;
    h = from.h * k;
  }
  return { x: left ? fx - w : fx, y: top ? fy - h : fy, w, h };
}

function parseClipboard(raw: string): BoardElement[] {
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? parseElements(list) : [];
  } catch {
    return [];
  }
}
