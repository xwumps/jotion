import { describe, expect, it } from 'vitest';
import { LOOP, renderSound, SOUNDS } from './soundscape';

const RATE = 8000;
/** Fester Zufall, damit der Test immer dasselbe rechnet */
function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

describe('Klänge', () => {
  it.each(SOUNDS)('%s: gültige Werte, hörbar und nicht übersteuert', (sound) => {
    const out = renderSound(sound, RATE, seeded());
    expect(out.length).toBe(LOOP * RATE);
    const peak = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(Number.isFinite(peak)).toBe(true);
    expect(peak).toBeGreaterThan(0.05);
    // Höchstens einzelne Spitzen dürfen gekappt sein
    expect(out.filter((x) => Math.abs(x) >= 1).length).toBeLessThan(out.length / 1000);
  });

  it.each(SOUNDS)('%s: die Schleife hat keine Naht', (sound) => {
    const out = renderSound(sound, RATE, seeded(7));
    const steps = out.slice(1).map((x, i) => Math.abs(x - out[i]!));
    const seam = Math.abs(out[0]! - out[out.length - 1]!);
    expect(seam).toBeLessThanOrEqual(steps.reduce((m, x) => Math.max(m, x), 0));
  });
});
