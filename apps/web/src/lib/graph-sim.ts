/**
 * Kleine Kraft-Simulation für den Graph: Punkte stoßen sich ab, Linien ziehen zusammen, die Mitte
 * hält alles beieinander. Kühlt aus und bleibt dann stehen. Abstoßung paarweise mit Reichweite,
 * auf flachen Arrays bei 1000 Punkten wenige Millisekunden je Schritt.
 */
export interface SimLink {
  a: number;
  b: number;
  /** Wunschlänge */
  length: number;
}

const REPULSION = 900;
const RANGE = 420;
const CENTER = 0.018;
const FRICTION = 0.62;
const COOLING = 0.0165;
export const SIM_REST = 0.004;

export class GraphSim {
  readonly x: Float64Array;
  readonly y: Float64Array;
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  private readonly degree: Float64Array;
  alpha = 1;
  /** Mit der Maus gehaltener Punkt: bleibt, wo er ist */
  held = -1;

  constructor(
    readonly size: number,
    private readonly links: SimLink[],
    /** Bekannte Lage aus dem vorigen Aufbau (Filter geändert): ruhiger Übergang */
    start?: (i: number) => { x: number; y: number } | undefined,
  ) {
    this.x = new Float64Array(size);
    this.y = new Float64Array(size);
    this.vx = new Float64Array(size);
    this.vy = new Float64Array(size);
    this.degree = new Float64Array(size);
    for (const l of links) {
      this.degree[l.a]!++;
      this.degree[l.b]!++;
    }
    for (let i = 0; i < size; i++) {
      // Sonnenblumen-Anordnung: gleichmäßig verteilt und immer gleich (kein Zufall)
      const r = 14 * Math.sqrt(i + 0.5);
      const angle = i * Math.PI * (3 - Math.sqrt(5));
      const known = start?.(i);
      this.x[i] = known?.x ?? r * Math.cos(angle);
      this.y[i] = known?.y ?? r * Math.sin(angle);
    }
  }

  get resting(): boolean {
    return this.alpha < SIM_REST;
  }

  reheat(alpha = 0.3): void {
    this.alpha = Math.max(this.alpha, alpha);
  }

  tick(): void {
    const { x, y, vx, vy, size, alpha } = this;
    for (let i = 0; i < size; i++) {
      const xi = x[i]!;
      const yi = y[i]!;
      let fx = 0;
      let fy = 0;
      for (let j = i + 1; j < size; j++) {
        const dx = xi - x[j]!;
        const dy = yi - y[j]!;
        const d2 = dx * dx + dy * dy;
        if (d2 > RANGE * RANGE) continue;
        // Mindestabstand, damit übereinander liegende Punkte nicht wegschießen
        const f = (REPULSION * alpha) / Math.max(d2, 60);
        // Genau übereinander: irgendeine, aber feste Richtung
        const px = d2 ? dx * f : f;
        const py = dy * f;
        fx += px;
        fy += py;
        vx[j]! -= px;
        vy[j]! -= py;
      }
      vx[i]! += fx - xi * CENTER * alpha;
      vy[i]! += fy - yi * CENTER * alpha;
    }
    for (const { a, b, length } of this.links) {
      const dx = x[b]! - x[a]!;
      const dy = y[b]! - y[a]!;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const da = this.degree[a]!;
      const db = this.degree[b]!;
      const f = (((d - length) / d) * alpha * 0.9) / Math.min(da, db);
      // Der stärker verknüpfte Punkt bewegt sich weniger
      const share = da / (da + db);
      vx[a]! += dx * f * (1 - share);
      vy[a]! += dy * f * (1 - share);
      vx[b]! -= dx * f * share;
      vy[b]! -= dy * f * share;
    }
    for (let i = 0; i < size; i++) {
      vx[i]! *= FRICTION;
      vy[i]! *= FRICTION;
      if (i === this.held) {
        vx[i] = 0;
        vy[i] = 0;
        continue;
      }
      x[i]! += vx[i]!;
      y[i]! += vy[i]!;
    }
    this.alpha *= 1 - COOLING;
  }
}

export interface View {
  /** Bildschirmposition des Graph-Ursprungs */
  x: number;
  y: number;
  scale: number;
}
export const MIN_SCALE = 0.08;
export const MAX_SCALE = 6;

/** Ausschnitt, der alle Punkte mit Rand zeigt */
export function fitView(
  sim: Pick<GraphSim, 'x' | 'y' | 'size'>,
  width: number,
  height: number,
  margin = 60,
): View {
  if (!sim.size) return { x: width / 2, y: height / 2, scale: 1 };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < sim.size; i++) {
    x0 = Math.min(x0, sim.x[i]!);
    x1 = Math.max(x1, sim.x[i]!);
    y0 = Math.min(y0, sim.y[i]!);
    y1 = Math.max(y1, sim.y[i]!);
  }
  const scale = Math.min(
    1.6,
    Math.max(
      MIN_SCALE,
      Math.min((width - 2 * margin) / (x1 - x0 || 1), (height - 2 * margin) / (y1 - y0 || 1)),
    ),
  );
  return {
    scale,
    x: width / 2 - ((x0 + x1) / 2) * scale,
    y: height / 2 - ((y0 + y1) / 2) * scale,
  };
}

/** Zoomen, ohne dass der Punkt unter dem Zeiger wegrutscht */
export function zoomAt(v: View, px: number, py: number, factor: number): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
  const k = scale / v.scale;
  return { scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
}
