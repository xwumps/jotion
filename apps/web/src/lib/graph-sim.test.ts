import { describe, expect, it } from 'vitest';
import { fitView, GraphSim, zoomAt } from './graph-sim';

const run = (sim: GraphSim) => {
  let n = 0;
  while (!sim.resting && n++ < 2000) sim.tick();
  return n;
};
const dist = (s: GraphSim, a: number, b: number) =>
  Math.hypot(s.x[a]! - s.x[b]!, s.y[a]! - s.y[b]!);

describe('Kraft-Simulation', () => {
  it('kommt zur Ruhe, Verbundene liegen näher als Fremde', () => {
    // Zwei Dreiecke ohne Verbindung
    const l = (a: number, b: number) => ({ a, b, length: 60 });
    const sim = new GraphSim(6, [l(0, 1), l(1, 2), l(0, 2), l(3, 4), l(4, 5), l(3, 5)]);
    expect(run(sim)).toBeLessThan(500);
    const inner = Math.max(dist(sim, 0, 1), dist(sim, 1, 2), dist(sim, 0, 2));
    const outer = Math.min(dist(sim, 0, 3), dist(sim, 1, 4), dist(sim, 2, 5));
    expect(inner).toBeLessThan(outer);
    expect([...sim.x, ...sim.y].every(Number.isFinite)).toBe(true);
  });

  it('trennt Punkte am selben Ort und hält einen gehaltenen fest', () => {
    const sim = new GraphSim(3, [], () => ({ x: 5, y: 5 }));
    sim.held = 0;
    run(sim);
    expect([sim.x[0], sim.y[0]]).toEqual([5, 5]);
    expect(dist(sim, 0, 1)).toBeGreaterThan(5);
    expect(dist(sim, 1, 2)).toBeGreaterThan(5);
  });

  it('1000 Punkte: ein Schritt passt in ein Bild', () => {
    const links = Array.from({ length: 1500 }, (_, i) => ({
      a: i % 1000,
      b: (i * 7 + 13) % 1000,
      length: 60,
    })).filter((x) => x.a !== x.b);
    const sim = new GraphSim(1000, links);
    const t = performance.now();
    for (let i = 0; i < 50; i++) sim.tick();
    // Großzügig für langsame CI-Rechner; lokal wenige Millisekunden
    expect((performance.now() - t) / 50).toBeLessThan(40);
  });
});

it('Ausschnitt zeigt alles, Zoomen hält den Punkt unter dem Zeiger', () => {
  const v = fitView(
    { size: 2, x: new Float64Array([-500, 500]), y: new Float64Array([0, 0]) },
    800,
    600,
  );
  expect(-500 * v.scale + v.x).toBeCloseTo(60);
  expect(500 * v.scale + v.x).toBeCloseTo(740);
  const z = zoomAt(v, 200, 100, 2);
  expect((200 - z.x) / z.scale).toBeCloseTo((200 - v.x) / v.scale);
});
