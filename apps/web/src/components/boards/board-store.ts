import {
  boardMap,
  byLayer,
  elementFromMap,
  putElements,
  readElement,
  type BoardElement,
  type BoardElementType,
} from '@jotion/editor/board';
import * as Y from 'yjs';
import { lineGeometry } from './geometry';

export type Patch = Partial<Omit<BoardElement, 'id' | 'type'>>;

export const newId = () => crypto.randomUUID();

/**
 * Elemente eines Boards als unveränderliche Objekte, aktuell gehalten aus dem Yjs-Dokument.
 * Nur geänderte Elemente werden neu gelesen; alle anderen behalten ihr Objekt, damit React sie
 * nicht neu zeichnet.
 */
export class BoardStore {
  private byId = new Map<string, BoardElement>();
  private snapshot: BoardElement[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly map: Y.Map<unknown>;
  readonly undo: Y.UndoManager;

  constructor(private readonly doc: Y.Doc) {
    this.map = boardMap(doc);
    this.map.forEach((v, id) => this.read(id, v));
    this.publish();
    this.map.observeDeep(this.onChange);
    // Schritte trennt change() selbst: Tippen in einem Zettel bleibt so ein Schritt
    this.undo = new Y.UndoManager(this.map, {
      captureTimeout: 60 * 60_000,
      trackedOrigins: new Set([this]),
    });
    this.undo.on('stack-item-added', this.emit);
    this.undo.on('stack-item-popped', this.emit);
  }

  destroy() {
    this.map.unobserveDeep(this.onChange);
    this.undo.destroy();
    this.listeners.clear();
  }

  readonly subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  readonly elements = () => this.snapshot;
  readonly get = (id: string) => this.byId.get(id);
  readonly history = () => (this.undo.canUndo() ? 1 : 0) + (this.undo.canRedo() ? 2 : 0);

  topZ() {
    return this.snapshot.reduce((m, e) => Math.max(m, e.z), 0);
  }

  /** Eine Änderung mit eigenem Schritt für Rückgängig; `join` hängt sie an den letzten an */
  change(fn: () => void, join = false) {
    if (!join) this.undo.stopCapturing();
    this.doc.transact(fn, this);
  }

  add(elements: BoardElement[], join = false) {
    if (elements.length) this.change(() => putElements(this.doc, elements), join);
  }

  patch(patches: Map<string, Patch>, join = false) {
    if (!patches.size) return;
    this.change(() => {
      for (const [id, patch] of patches) {
        const m = this.map.get(id);
        if (!(m instanceof Y.Map)) continue;
        for (const [k, v] of Object.entries(patch)) {
          const old: unknown = m.get(k);
          if (v === undefined) {
            if (m.has(k)) m.delete(k);
          } else if (old !== v) m.set(k, v);
        }
      }
    }, join);
  }

  remove(ids: Iterable<string>, join = false) {
    const gone = new Set([...ids].filter((id) => this.map.has(id)));
    if (!gone.size) return;
    // Linien an gelöschten Elementen bleiben dort stehen, wo sie gerade sind
    const loose = new Map<string, Patch>();
    for (const el of this.snapshot)
      if (el.type === 'line' && !gone.has(el.id)) {
        const patch = detach(el, gone, this.get);
        if (patch) loose.set(el.id, patch);
      }
    this.change(() => {
      this.patch(loose, true);
      for (const id of gone) this.map.delete(id);
    }, join);
  }

  private readonly onChange = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
    const ids = new Set<string>();
    for (const e of events) {
      if (e.target === this.map) for (const id of e.changes.keys.keys()) ids.add(id);
      else if (e.path.length) ids.add(String(e.path[0]));
    }
    for (const id of ids) this.read(id, this.map.get(id));
    this.publish();
  };

  private read(id: string, value: unknown) {
    const el = elementFromMap(id, value);
    if (el) this.byId.set(id, el);
    else this.byId.delete(id);
  }

  private publish() {
    this.snapshot = [...this.byId.values()].sort(byLayer);
    this.emit();
  }

  private readonly emit = () => {
    for (const l of this.listeners) l();
  };
}

/** Enden einer Linie, die an `ids` haften, an ihrer jetzigen Stelle festhalten */
function detach(
  line: BoardElement,
  ids: Set<string>,
  get: (id: string) => BoardElement | undefined,
): Patch | null {
  const a = !!line.from && ids.has(line.from);
  const b = !!line.to && ids.has(line.to);
  if (!a && !b) return null;
  const g = lineGeometry(line, get);
  return {
    ...(a ? { from: undefined, x: g.a.x, y: g.a.y } : {}),
    ...(b ? { to: undefined, x2: g.b.x, y2: g.b.y } : {}),
  };
}

/** Kopien mit neuen IDs; Linien haften an den Kopien, sonst an nichts mehr */
export function cloneElements(
  elements: BoardElement[],
  dx: number,
  dy: number,
  z: number,
  get: (id: string) => BoardElement | undefined,
): BoardElement[] {
  const ids = new Map(elements.map((e) => [e.id, newId()]));
  const outside = new Set(
    elements.flatMap((e) => [e.from, e.to]).filter((id): id is string => !!id && !ids.has(id)),
  );
  return [...elements].sort(byLayer).map((e, i) => {
    const el: BoardElement = { ...e, ...(e.type === 'line' ? detach(e, outside, get) : null) };
    return {
      ...el,
      id: ids.get(e.id)!,
      x: el.x + dx,
      y: el.y + dy,
      z: z + i + 1,
      ...(el.type === 'line'
        ? {
            x2: (el.x2 ?? el.x) + dx,
            y2: (el.y2 ?? el.y) + dy,
            from: el.from && ids.get(el.from),
            to: el.to && ids.get(el.to),
          }
        : {}),
    };
  });
}

/** Neues Element mit Standardwerten */
export function makeElement(type: BoardElementType, props: Partial<BoardElement>): BoardElement {
  return {
    id: newId(),
    type,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    z: 0,
    color: 'default',
    size: 'm',
    text: '',
    ...props,
  };
}

/** Fremde Daten (API, Zwischenablage) prüfen; Unbrauchbares fällt weg */
export function parseElements(raw: unknown[]): BoardElement[] {
  return raw
    .map((e) => readElement(String((e as BoardElement).id), e as Record<string, unknown>))
    .filter((e): e is BoardElement => e !== null);
}
