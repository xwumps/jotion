import type { BoardElement } from '@jotion/editor/board';

/** Rechnen auf dem Whiteboard: Grenzen, Treffer, Haften von Linien, Hilfslinien, Striche. */

export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  w: number;
  h: number;
}
/** Sucht ein Element nach ID (für Linien, die an Elementen haften) */
export type Lookup = (id: string) => BoardElement | undefined;

export const PEN_WIDTH = { s: 3, m: 5, l: 9, xl: 16 } as const;
export const MARKER_WIDTH = { s: 12, m: 20, l: 32, xl: 48 } as const;
export const LINE_WIDTH = { s: 1.5, m: 2.5, l: 4, xl: 7 } as const;
/** Abstand einer haftenden Linie zum Element */
const GAP = 5;

export const strokeWidth = (el: BoardElement) =>
  el.type === 'line' ? LINE_WIDTH[el.size] : el.marker ? MARKER_WIDTH[el.size] : PEN_WIDTH[el.size];

export const center = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Woran Linien haften können */
export const attachable = (el: BoardElement) =>
  el.type !== 'line' && el.type !== 'pen' && el.type !== 'frame';

// ------------------------------------------------------------------ Linien

/** Punkt auf dem Rand eines Elements in Richtung von `toward`, mit etwas Abstand */
export function outlinePoint(el: BoardElement, toward: Point): Point {
  const c = center(el);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  const len = Math.hypot(dx, dy);
  if (!len) return c;
  const rx = Math.max(1, el.w / 2);
  const ry = Math.max(1, el.h / 2);
  let t: number;
  if (el.type === 'shape' && el.shape === 'ellipse') t = 1 / Math.hypot(dx / rx, dy / ry);
  else if (el.type === 'shape' && el.shape === 'diamond')
    t = 1 / (Math.abs(dx) / rx + Math.abs(dy) / ry);
  else t = Math.min(rx / Math.abs(dx || 1e-9), ry / Math.abs(dy || 1e-9));
  t += GAP / len;
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/** Mitte der Seite, die am besten zu `toward` zeigt, und ihre Richtung nach außen */
function sidePoint(el: BoardElement, toward: Point): { p: Point; n: Point } {
  const c = center(el);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  const horizontal = Math.abs(dx) / Math.max(1, el.w) >= Math.abs(dy) / Math.max(1, el.h);
  const n = horizontal ? { x: Math.sign(dx) || 1, y: 0 } : { x: 0, y: Math.sign(dy) || 1 };
  return {
    p: { x: c.x + n.x * (el.w / 2 + GAP), y: c.y + n.y * (el.h / 2 + GAP) },
    n,
  };
}

export interface LineGeometry {
  a: Point;
  b: Point;
  /** Kontrollpunkte einer geschwungenen Linie */
  c?: [Point, Point];
}

export function lineGeometry(el: BoardElement, get: Lookup): LineGeometry {
  const from = el.from ? get(el.from) : undefined;
  const to = el.to && el.to !== el.from ? get(el.to) : undefined;
  const a0 = from ? center(from) : { x: el.x, y: el.y };
  const b0 = to ? center(to) : { x: el.x2 ?? el.x, y: el.y2 ?? el.y };
  if (!el.curve)
    return {
      a: from ? outlinePoint(from, b0) : a0,
      b: to ? outlinePoint(to, a0) : b0,
    };
  const loose = (p: Point, other: Point): { p: Point; n: Point } => {
    const dx = other.x - p.x;
    const dy = other.y - p.y;
    return {
      p,
      n:
        Math.abs(dx) >= Math.abs(dy)
          ? { x: Math.sign(dx) || 1, y: 0 }
          : { x: 0, y: Math.sign(dy) || 1 },
    };
  };
  const s = from ? sidePoint(from, b0) : loose(a0, b0);
  const e = to ? sidePoint(to, a0) : loose(b0, a0);
  const d = Math.max(24, Math.hypot(e.p.x - s.p.x, e.p.y - s.p.y) * 0.42);
  return {
    a: s.p,
    b: e.p,
    c: [
      { x: s.p.x + s.n.x * d, y: s.p.y + s.n.y * d },
      { x: e.p.x + e.n.x * d, y: e.p.y + e.n.y * d },
    ],
  };
}

/** Linie als Punktfolge (für Treffer und Grenzen) */
export function linePoints({ a, b, c }: LineGeometry, steps = 20): Point[] {
  if (!c) return [a, b];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    const mix = (k: 'x' | 'y') =>
      u * u * u * a[k] + 3 * u * u * t * c[0][k] + 3 * u * t * t * c[1][k] + t * t * t * b[k];
    return { x: mix('x'), y: mix('y') };
  });
}

// ----------------------------------------------------------------- Grenzen

export function pointsBox(points: Point[]): Box {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of points) {
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export function elementBox(el: BoardElement, get: Lookup): Box {
  if (el.type === 'line') return pointsBox(linePoints(lineGeometry(el, get)));
  return { x: el.x, y: el.y, w: el.w, h: el.h };
}

export function unionBox(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  return pointsBox(
    boxes.flatMap((b) => [
      { x: b.x, y: b.y },
      { x: b.x + b.w, y: b.y + b.h },
    ]),
  );
}

export const overlaps = (a: Box, b: Box) =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
export const contains = (outer: Box, inner: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;
export const inBox = (b: Box, p: Point, pad = 0) =>
  p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad;
export const grow = (b: Box, by: number): Box => ({
  x: b.x - by,
  y: b.y - by,
  w: b.w + by * 2,
  h: b.h + by * 2,
});
export const boxFrom = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});

// ----------------------------------------------------------------- Treffer

export function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Trifft der Punkt das Element? `tol` ist die Toleranz in Board-Einheiten. */
export function hitTest(el: BoardElement, p: Point, tol: number, get: Lookup): boolean {
  switch (el.type) {
    case 'line': {
      const pts = linePoints(lineGeometry(el, get));
      const reach = tol + strokeWidth(el) / 2;
      return pts.some((q, i) => i > 0 && segmentDistance(p, pts[i - 1]!, q) <= reach);
    }
    case 'pen': {
      const reach = tol + strokeWidth(el) / 2;
      if (!inBox(el, p, reach)) return false;
      const pts = el.pts ?? [];
      const at = (i: number) => ({ x: el.x + pts[i]!, y: el.y + pts[i + 1]! });
      if (pts.length < 6) return segmentDistance(p, at(0), at(0)) <= reach;
      for (let i = 3; i < pts.length; i += 3)
        if (segmentDistance(p, at(i - 3), at(i)) <= reach) return true;
      return false;
    }
    case 'frame':
      // Nur Titel und Rand, damit man im Rahmen auswählen und zeichnen kann
      return (
        (inBox(el, p, tol) && !inBox(grow(el, -tol), p)) ||
        inBox({ x: el.x, y: el.y - 26, w: Math.min(el.w, 220), h: 26 }, p)
      );
    case 'shape': {
      if (!inBox(el, p, tol)) return false;
      const c = center(el);
      const nx = (p.x - c.x) / (el.w / 2 + tol);
      const ny = (p.y - c.y) / (el.h / 2 + tol);
      if (el.shape === 'ellipse') return nx * nx + ny * ny <= 1;
      if (el.shape === 'diamond') return Math.abs(nx) + Math.abs(ny) <= 1;
      return true;
    }
    default:
      return inBox(el, p, tol);
  }
}

/** Oberstes getroffenes Element (`elements` von unten nach oben) */
export function topHit(
  elements: BoardElement[],
  p: Point,
  tol: number,
  get: Lookup,
  accept: (el: BoardElement) => boolean = () => true,
): BoardElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i]!;
    if (accept(el) && hitTest(el, p, tol, get)) return el;
  }
  return null;
}

/** Auswahlkasten: Rahmen müssen ganz darin liegen, alles andere nur berührt werden */
export function inSelection(el: BoardElement, box: Box, get: Lookup): boolean {
  const b = elementBox(el, get);
  if (el.type === 'frame') return contains(box, b);
  if (!overlaps(box, b)) return false;
  if (el.type === 'line' || el.type === 'pen') {
    const pts =
      el.type === 'line'
        ? linePoints(lineGeometry(el, get), 40)
        : Array.from({ length: (el.pts?.length ?? 0) / 3 }, (_, i) => ({
            x: el.x + el.pts![i * 3]!,
            y: el.y + el.pts![i * 3 + 1]!,
          }));
    return (
      pts.some((p) => inBox(box, p)) ||
      pts.some((p, i) => {
        if (!i) return false;
        const m = { x: (p.x + pts[i - 1]!.x) / 2, y: (p.y + pts[i - 1]!.y) / 2 };
        return inBox(box, m);
      })
    );
  }
  return true;
}

// ------------------------------------------------------------- Hilfslinien

export interface Guide {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

/** Rastet einen Kasten an Kanten und Mitten anderer Kästen ein; liefert Versatz und Hilfslinien. */
export function snapBox(box: Box, others: Box[], tol: number): { d: Point; guides: Guide[] } {
  const edges = (b: Box, axis: 'x' | 'y') => {
    const s = b[axis];
    const l = axis === 'x' ? b.w : b.h;
    return [s, s + l / 2, s + l];
  };
  const best = (axis: 'x' | 'y') => {
    let d: number | null = null;
    for (const o of others)
      for (const e of edges(o, axis))
        for (const m of edges(box, axis))
          if (Math.abs(e - m) <= tol && (d === null || Math.abs(e - m) < Math.abs(d))) d = e - m;
    return d;
  };
  const dx = best('x');
  const dy = best('y');
  const d = { x: dx ?? 0, y: dy ?? 0 };
  const moved = { ...box, x: box.x + d.x, y: box.y + d.y };
  const guides: Guide[] = [];
  const collect = (axis: 'x' | 'y') => {
    const cross = axis === 'x' ? 'y' : 'x';
    const len = (b: Box) => (axis === 'x' ? b.h : b.w);
    for (const at of edges(moved, axis)) {
      const hits = others.filter((o) => edges(o, axis).some((e) => Math.abs(e - at) < 0.01));
      if (!hits.length) continue;
      const all = [...hits, moved];
      guides.push({
        axis,
        at,
        from: Math.min(...all.map((b) => b[cross])),
        to: Math.max(...all.map((b) => b[cross] + len(b))),
      });
    }
  };
  if (dx !== null) collect('x');
  if (dy !== null) collect('y');
  return { d, guides };
}

// ------------------------------------------------------------ Verändern

/** Überträgt ein Element von einem Auswahlkasten auf einen anderen (Größe ändern) */
export function scaleElement(el: BoardElement, from: Box, to: Box): Partial<BoardElement> {
  const sx = from.w ? to.w / from.w : 1;
  const sy = from.h ? to.h / from.h : 1;
  const px = (x: number) => to.x + (x - from.x) * sx;
  const py = (y: number) => to.y + (y - from.y) * sy;
  if (el.type === 'line')
    return { x: px(el.x), y: py(el.y), x2: px(el.x2 ?? el.x), y2: py(el.y2 ?? el.y) };
  return {
    x: px(el.x),
    y: py(el.y),
    w: el.w * sx,
    h: el.h * sy,
    ...(el.type === 'text' ? { wrap: true } : {}),
    ...(el.pts
      ? { pts: el.pts.map((v, i) => (i % 3 === 0 ? v * sx : i % 3 === 1 ? v * sy : v)) }
      : {}),
  };
}

export type Alignment =
  'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'spreadX' | 'spreadY';

/** Verschiebung je Kasten, um alle auszurichten oder gleichmäßig zu verteilen */
export function align(boxes: Box[], how: Alignment): Point[] {
  const u = unionBox(boxes);
  if (!u) return [];
  if (how === 'spreadX' || how === 'spreadY') {
    const axis = how === 'spreadX' ? 'x' : 'y';
    const size = how === 'spreadX' ? 'w' : 'h';
    const order = boxes.map((b, i) => ({ b, i })).sort((p, q) => p.b[axis] - q.b[axis]);
    const gap = (u[size] - boxes.reduce((n, b) => n + b[size], 0)) / Math.max(1, boxes.length - 1);
    const out: Point[] = boxes.map(() => ({ x: 0, y: 0 }));
    let at = u[axis];
    for (const { b, i } of order) {
      out[i]![axis] = at - b[axis];
      at += b[size] + gap;
    }
    return out;
  }
  return boxes.map((b) => ({
    x:
      how === 'left'
        ? u.x - b.x
        : how === 'right'
          ? u.x + u.w - b.x - b.w
          : how === 'centerX'
            ? u.x + u.w / 2 - b.x - b.w / 2
            : 0,
    y:
      how === 'top'
        ? u.y - b.y
        : how === 'bottom'
          ? u.y + u.h - b.y - b.h
          : how === 'centerY'
            ? u.y + u.h / 2 - b.y - b.h / 2
            : 0,
  }));
}

// ----------------------------------------------------------------- Striche

/** Punkte auf einer (fast) geraden Strecke weglassen (Ramer-Douglas-Peucker) */
export function simplify(pts: number[], tol: number): number[] {
  const n = pts.length / 3;
  if (n < 3) return pts;
  const at = (i: number) => ({ x: pts[i * 3]!, y: pts[i * 3 + 1]! });
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let far = -1;
    let max = tol;
    for (let i = s + 1; i < e; i++) {
      const d = segmentDistance(at(i), at(s), at(e));
      if (d > max) {
        max = d;
        far = i;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([s, far], [far, e]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 3]!, pts[i * 3 + 1]!, pts[i * 3 + 2]!);
  return out;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Rohe Punkte (Board-Koordinaten) in ein Element: Ecke, Größe und gerundete relative Punkte */
export function strokeElement(
  raw: number[],
  tol: number,
): Pick<BoardElement, 'x' | 'y' | 'w' | 'h' | 'pts'> {
  const pts = simplify(raw, tol);
  const box = pointsBox(
    Array.from({ length: pts.length / 3 }, (_, i) => ({ x: pts[i * 3]!, y: pts[i * 3 + 1]! })),
  );
  return {
    x: r1(box.x),
    y: r1(box.y),
    w: r1(box.w),
    h: r1(box.h),
    pts: pts.map((v, i) =>
      i % 3 === 0 ? r1(v - box.x) : i % 3 === 1 ? r1(v - box.y) : Math.round(v * 100) / 100,
    ),
  };
}

const f = (n: number) => String(r1(n));

/** Weiche Mittellinie durch alle Punkte (Textmarker) */
export function centerPath(pts: number[]): string {
  const n = pts.length / 3;
  if (!n) return '';
  const x = (i: number) => pts[i * 3]!;
  const y = (i: number) => pts[i * 3 + 1]!;
  let d = `M${f(x(0))} ${f(y(0))}`;
  if (n === 1) return `${d}l0.1 0`;
  for (let i = 1; i < n - 1; i++)
    d += `Q${f(x(i))} ${f(y(i))} ${f((x(i) + x(i + 1)) / 2)} ${f((y(i) + y(i + 1)) / 2)}`;
  return `${d}L${f(x(n - 1))} ${f(y(n - 1))}`;
}

/** Umriss eines Strichs, dessen Breite dem Druck folgt (0 bis 1) */
export function strokeOutline(pts: number[], width: number): string {
  // Kurven glätten: zwischen den gespeicherten Punkten nach Catmull-Rom auffüllen
  const p = densify(pts);
  const n = p.length;
  const radius = (i: number) => (width / 2) * (0.5 + p[i]!.p);
  if (!n) return '';
  if (n === 1) {
    const r = Math.max(width / 2, radius(0));
    return dot(p[0]!, r);
  }
  const left: Point[] = [];
  const right: Point[] = [];
  let extra = '';
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)]!;
    const b = p[Math.min(n - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const r = radius(i);
    left.push({ x: p[i]!.x - nx * r, y: p[i]!.y - ny * r });
    right.push({ x: p[i]!.x + nx * r, y: p[i]!.y + ny * r });
    // Spitze Kehren mit einem Punkt auffüllen, sonst wird der Strich dort dünn
    if (i > 0 && i < n - 1) {
      const c = p[i]!;
      if ((c.x - a.x) * (b.x - c.x) + (c.y - a.y) * (b.y - c.y) < 0) extra += dot(c, r);
    }
  }
  const smooth = (line: Point[]) => {
    let d = '';
    for (let i = 1; i < line.length - 1; i++)
      d += `Q${f(line[i]!.x)} ${f(line[i]!.y)} ${f((line[i]!.x + line[i + 1]!.x) / 2)} ${f((line[i]!.y + line[i + 1]!.y) / 2)}`;
    const e = line[line.length - 1]!;
    return `${d}L${f(e.x)} ${f(e.y)}`;
  };
  const re = radius(n - 1);
  const rs = radius(0);
  const back = right.reverse();
  return (
    `M${f(left[0]!.x)} ${f(left[0]!.y)}${smooth(left)}` +
    `A${f(re)} ${f(re)} 0 0 1 ${f(back[0]!.x)} ${f(back[0]!.y)}${smooth(back)}` +
    `A${f(rs)} ${f(rs)} 0 0 1 ${f(left[0]!.x)} ${f(left[0]!.y)}Z${extra}`
  );
}

const dot = (c: Point, r: number) =>
  `M${f(c.x - r)} ${f(c.y)}a${f(r)} ${f(r)} 0 0 1 ${f(r * 2)} 0a${f(r)} ${f(r)} 0 0 1 ${f(-r * 2)} 0Z`;

function densify(pts: number[]): { x: number; y: number; p: number }[] {
  const n = pts.length / 3;
  const at = (i: number) => {
    const k = Math.max(0, Math.min(n - 1, i)) * 3;
    return { x: pts[k]!, y: pts[k + 1]!, p: pts[k + 2]! };
  };
  const out = n ? [at(0)] : [];
  for (let i = 0; i < n - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(1, Math.min(8, Math.round(len / 8)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const mix = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (c - a) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (3 * b - a - 3 * c + d) * t * t * t);
      out.push({
        x: mix(p0.x, p1.x, p2.x, p3.x),
        y: mix(p0.y, p1.y, p2.y, p3.y),
        p: p1.p + (p2.p - p1.p) * t,
      });
    }
  }
  return out;
}
