'use client';

import type { GraphNodeDto } from '@jotion/shared';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { fitView, GraphSim, zoomAt, type SimLink, type View } from '@/lib/graph-sim';

export interface GraphModel {
  nodes: GraphNodeDto[];
  /** Verweise und (gestrichelt) Eltern-Kind-Beziehungen, Indizes in nodes */
  links: { a: number; b: number; tree: boolean }[];
}
export interface GraphHandle {
  /** Punkt in die Mitte holen */
  focus: (id: string) => void;
  zoom: (factor: number) => void;
  fit: () => void;
}

/** Farben der Punkte (Design-Tokens, auch für die Legende) */
export const NODE_COLORS = {
  team: '--c-gray',
  private: '--c-purple',
  database: '--c-blue',
  row: '--c-green',
} as const;
export const nodeGroup = (n: GraphNodeDto): keyof typeof NODE_COLORS =>
  n.kind === 'page' ? (n.scope === 'PRIVATE' ? 'private' : 'team') : n.kind;

const LABEL_FONT = '12px ui-sans-serif, -apple-system, "Segoe UI", sans-serif';
const CLICK_TOLERANCE = 5;

/** Zeichenfläche des Graphen: Simulation, Zoomen, Ziehen, Hervorheben. */
export function GraphCanvas({
  model,
  centerId,
  selectedId,
  matches,
  untitled,
  label,
  onOpen,
  onSelect,
  ref,
}: {
  model: GraphModel;
  /** Seite, um die es im lokalen Graph geht */
  centerId?: string;
  selectedId: string | null;
  /** Suchtreffer; null ohne Suche */
  matches: Set<string> | null;
  untitled: string;
  label: string;
  onOpen: (id: string, newTab: boolean) => void;
  onSelect: (id: string | null) => void;
  ref: Ref<GraphHandle>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { resolvedTheme } = useTheme();
  const g = useRef({
    model,
    sim: new GraphSim(0, []),
    radius: [] as number[],
    near: [] as number[][],
    byDegree: [] as number[],
    view: { x: 0, y: 0, scale: 1 } as View,
    /** Ausschnitt folgt der Simulation, bis der Nutzer selbst schiebt oder zoomt */
    follow: true,
    hover: -1,
    frame: 0,
    colors: {} as Record<string, string>,
    width: 0,
    height: 0,
  });
  const props = useRef({ centerId, selectedId, matches, untitled });
  props.current = { centerId, selectedId, matches, untitled };

  const draw = useCallback(() => {
    const s = g.current;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { sim, model: m, radius, near, view, colors } = s;
    const { centerId: center, selectedId: selected, matches: found } = props.current;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, s.width, s.height);
    const active = s.hover >= 0 ? s.hover : m.nodes.findIndex((n) => n.id === selected);
    const lit = active >= 0 ? new Set([active, ...near[active]!]) : null;
    const dim = (i: number) => (lit ? !lit.has(i) : found ? !found.has(m.nodes[i]!.id) : false);
    const X = (i: number) => sim.x[i]! * view.scale + view.x;
    const Y = (i: number) => sim.y[i]! * view.scale + view.y;

    // Linien gesammelt je Art: ein Pfad statt tausender einzelner
    const lines = (want: (l: GraphModel['links'][number]) => boolean, color: string, a: number) => {
      ctx.strokeStyle = color;
      ctx.globalAlpha = a;
      ctx.beginPath();
      for (const l of m.links) {
        if (!want(l)) continue;
        ctx.moveTo(X(l.a), Y(l.a));
        ctx.lineTo(X(l.b), Y(l.b));
      }
      ctx.stroke();
    };
    const isLit = (l: { a: number; b: number }) => l.a === active || l.b === active;
    const faint = lit || found ? 0.12 : 1;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    lines((l) => l.tree && !(lit && isLit(l)), colors.line!, 0.5 * faint);
    if (lit) lines((l) => l.tree && isLit(l), colors.accent!, 0.7);
    ctx.setLineDash([]);
    lines((l) => !l.tree && !(lit && isLit(l)), colors.line!, 0.8 * faint);
    if (lit) lines((l) => !l.tree && isLit(l), colors.accent!, 0.9);

    // Punkte wachsen beim Zoomen etwas langsamer als die Abstände
    const grow = Math.pow(view.scale, 0.65);
    m.nodes.forEach((n, i) => {
      const [x, y] = [X(i), Y(i)];
      const r = Math.max(1.2, radius[i]! * grow);
      if (x < -r || y < -r || x > s.width + r || y > s.height + r) return;
      ctx.globalAlpha = dim(i) ? 0.16 : 1;
      ctx.fillStyle = i === active || n.id === center ? colors.accent! : colors[nodeGroup(n)]!;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (n.id === selected || n.id === center) {
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = colors.accent!;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r + 3.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    });

    // Beschriftung: wichtige zuerst, nie übereinander; beim Hineinzoomen werden es mehr
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = colors.bg!;
    const taken: [number, number, number, number][] = [];
    const limit = view.scale > 1.2 ? 220 : 90;
    const must = [active, m.nodes.findIndex((n) => n.id === center)].filter((i) => i >= 0);
    for (const i of [...must, ...s.byDegree]) {
      if (taken.length >= limit) break;
      if (dim(i)) continue;
      const [x, y] = [X(i), Y(i) + Math.max(1.2, radius[i]! * grow) + 4];
      if (x < -60 || y < -20 || x > s.width + 60 || y > s.height + 10) continue;
      const n = m.nodes[i]!;
      const full = n.title || props.current.untitled;
      const title = `${n.emoji ? `${n.emoji} ` : ''}${full.length > 28 ? `${full.slice(0, 27)}…` : full}`;
      const w = ctx.measureText(title).width / 2 + 4;
      const box: [number, number, number, number] = [x - w, y - 2, x + w, y + 15];
      if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]))
        continue;
      taken.push(box);
      ctx.globalAlpha = 0.85;
      ctx.strokeText(title, x, y);
      ctx.globalAlpha = 1;
      ctx.fillStyle = lit || found || must.includes(i) ? colors.fg! : colors.muted!;
      ctx.fillText(title, x, y);
    }
    ctx.globalAlpha = 1;
  }, []);

  /** Ein Bild anfordern; solange die Simulation läuft, folgen weitere von selbst */
  const wake = useCallback(() => {
    const s = g.current;
    if (s.frame) return;
    const step = () => {
      s.frame = 0;
      if (!s.sim.resting) {
        const end = performance.now() + 9;
        do s.sim.tick();
        while (!s.sim.resting && performance.now() < end && s.sim.alpha > 0.1);
        if (s.follow) s.view = fitView(s.sim, s.width, s.height);
      }
      draw();
      if (!s.sim.resting) s.frame = requestAnimationFrame(step);
    };
    s.frame = requestAnimationFrame(step);
  }, [draw]);

  useEffect(() => {
    const s = g.current;
    // Lage bekannter Punkte behalten, damit beim Filtern nicht alles neu springt
    const old = new Map(
      s.model.nodes.map((n, i) => [n.id, { x: s.sim.x[i] ?? 0, y: s.sim.y[i] ?? 0 }]),
    );
    const known = s.sim.size > 0;
    const near: number[][] = model.nodes.map(() => []);
    for (const l of model.links) {
      near[l.a]!.push(l.b);
      near[l.b]!.push(l.a);
    }
    s.model = model;
    s.near = near;
    s.radius = near.map((n) => 3.5 + Math.min(14, Math.sqrt(n.length) * 1.9));
    s.byDegree = near.map((_, i) => i).sort((a, b) => near[b]!.length - near[a]!.length);
    s.hover = -1;
    const links: SimLink[] = model.links.map((l) => ({
      a: l.a,
      b: l.b,
      length: 38 + s.radius[l.a]! + s.radius[l.b]!,
    }));
    s.sim = new GraphSim(model.nodes.length, links, (i) =>
      known ? old.get(model.nodes[i]!.id) : undefined,
    );
    s.follow = true;
    // Den wilden Anfang nicht zeigen; wer Bewegung reduziert hat, sieht gleich das Ergebnis
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const end = performance.now() + (still ? 3000 : 220);
    while (!s.sim.resting && performance.now() < end) s.sim.tick();
    if (still) s.sim.alpha = 0;
    s.view = fitView(s.sim, s.width, s.height);
    wake();
  }, [model, wake]);

  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const read = (v: string) => css.getPropertyValue(v).trim();
    g.current.colors = {
      bg: read('--bg'),
      fg: read('--fg'),
      muted: read('--fg-muted'),
      line: resolvedTheme === 'dark' ? '#4a4a4a' : '#cfcecb',
      accent: read('--accent'),
      ...Object.fromEntries(Object.entries(NODE_COLORS).map(([k, v]) => [k, read(v)])),
    };
    wake();
  }, [resolvedTheme, wake]);

  useEffect(() => wake(), [wake, selectedId, matches]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const s = g.current;
    const observer = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      s.width = r.width;
      s.height = r.height;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      if (s.follow) s.view = fitView(s.sim, s.width, s.height);
      // Sofort zeichnen: eine Größenänderung leert die Fläche
      draw();
    });
    observer.observe(canvas);
    // React registriert wheel passiv; hier muss das Scrollen der Seite unterbunden werden
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      s.follow = false;
      const r = canvas.getBoundingClientRect();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const speed = e.ctrlKey ? 0.01 : 0.0016;
      s.view = zoomAt(s.view, e.clientX - r.left, e.clientY - r.top, Math.exp(-px * speed));
      wake();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      canvas.removeEventListener('wheel', onWheel);
      cancelAnimationFrame(s.frame);
      s.frame = 0;
    };
  }, [draw, wake]);

  useImperativeHandle(
    ref,
    () => ({
      focus: (id) => {
        const s = g.current;
        const i = s.model.nodes.findIndex((n) => n.id === id);
        if (i < 0) return;
        s.follow = false;
        const scale = Math.max(1.2, s.view.scale);
        s.view = {
          scale,
          x: s.width / 2 - s.sim.x[i]! * scale,
          y: s.height / 2 - s.sim.y[i]! * scale,
        };
        wake();
      },
      zoom: (factor) => {
        const s = g.current;
        s.follow = false;
        s.view = zoomAt(s.view, s.width / 2, s.height / 2, factor);
        wake();
      },
      fit: () => {
        const s = g.current;
        s.follow = true;
        s.view = fitView(s.sim, s.width, s.height);
        wake();
      },
    }),
    [wake],
  );

  /** Punkt unter dem Zeiger; mit dem Finger großzügiger */
  const hit = (x: number, y: number, touch: boolean): number => {
    const { sim, view, radius } = g.current;
    let best = -1;
    let bestD = Infinity;
    const grow = Math.pow(view.scale, 0.65);
    for (let i = 0; i < sim.size; i++) {
      const d = Math.hypot(
        sim.x[i]! * view.scale + view.x - x,
        sim.y[i]! * view.scale + view.y - y,
      );
      if (d < bestD && d <= radius[i]! * grow + (touch ? 16 : 5)) {
        best = i;
        bestD = d;
      }
    }
    return best;
  };

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef({ node: -1, x: 0, y: 0, moved: false });
  const at = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const release = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    g.current.sim.held = -1;
  };

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label}
      data-testid="graph-canvas"
      className="absolute inset-0 size-full touch-none select-none outline-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const pos = at(e);
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, pos);
        // Zweiter Finger: ab jetzt zoomen, kein Antippen mehr
        press.current =
          pointers.current.size > 1
            ? { node: -1, ...pos, moved: true }
            : { node: hit(pos.x, pos.y, e.pointerType === 'touch'), ...pos, moved: false };
      }}
      onPointerMove={(e) => {
        const s = g.current;
        const pos = at(e);
        const last = pointers.current.get(e.pointerId);
        if (!last) {
          const over = e.pointerType === 'touch' ? -1 : hit(pos.x, pos.y, false);
          if (over !== s.hover) {
            s.hover = over;
            e.currentTarget.style.cursor = over >= 0 ? 'pointer' : 'grab';
            wake();
          }
          return;
        }
        const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
        pointers.current.set(e.pointerId, pos);
        const start = press.current;
        if (!start.moved && Math.hypot(pos.x - start.x, pos.y - start.y) < CLICK_TOLERANCE) return;
        start.moved = true;
        s.follow = false;
        if (other) {
          const before = Math.hypot(last.x - other.x, last.y - other.y) || 1;
          const now = Math.hypot(pos.x - other.x, pos.y - other.y) || 1;
          const mid = { x: (pos.x + other.x) / 2, y: (pos.y + other.y) / 2 };
          s.view = zoomAt(s.view, mid.x, mid.y, now / before);
          s.view.x += (pos.x - last.x) / 2;
          s.view.y += (pos.y - last.y) / 2;
        } else if (start.node >= 0) {
          s.sim.held = start.node;
          s.sim.x[start.node] = (pos.x - s.view.x) / s.view.scale;
          s.sim.y[start.node] = (pos.y - s.view.y) / s.view.scale;
          s.sim.reheat();
        } else {
          s.view = { ...s.view, x: s.view.x + pos.x - last.x, y: s.view.y + pos.y - last.y };
          e.currentTarget.style.cursor = 'grabbing';
        }
        wake();
      }}
      onPointerUp={(e) => {
        const { node, moved } = press.current;
        const known = pointers.current.has(e.pointerId);
        release(e);
        e.currentTarget.style.cursor = node >= 0 ? 'pointer' : 'grab';
        if (!known || moved) return;
        const id = g.current.model.nodes[node]?.id ?? null;
        // Mit dem Finger erst auswählen: es gibt kein Überfahren, und Punkte liegen eng
        if (id && e.pointerType !== 'touch') onOpen(id, e.metaKey || e.ctrlKey);
        else onSelect(id);
      }}
      onPointerCancel={release}
      onPointerLeave={() => {
        g.current.hover = -1;
        wake();
      }}
    />
  );
}
