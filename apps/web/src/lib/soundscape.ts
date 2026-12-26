/**
 * Klänge für den Fokus-Timer, im Browser berechnet statt als Dateien geladen. Jeder Klang ist
 * eine Schleife ohne hörbare Naht. Reine Rechnung ohne Browser-Schnittstellen, daher testbar.
 */
export const SOUNDS = ['rain', 'waves', 'wind', 'fire', 'night', 'noise'] as const;
export type Sound = (typeof SOUNDS)[number];

/** Länge der Schleife in Sekunden; alle langsamen Schwankungen gehen darin glatt auf */
export const LOOP = 16;
/** So lange blendet das Ende in den Anfang über */
const FADE = 0.5;

type Random = () => number;
const TAU = Math.PI * 2;

/** Tiefpass erster Ordnung */
function lowpass(hz: number, rate: number) {
  const a = 1 - Math.exp((-TAU * hz) / rate);
  let y = 0;
  return (x: number) => (y += a * (x - y));
}

/** Rosa Rauschen (Näherung von Paul Kellet) */
function pink(random: Random) {
  let a = 0;
  let b = 0;
  let c = 0;
  return () => {
    const w = random() * 2 - 1;
    a = 0.99765 * a + w * 0.099046;
    b = 0.963 * b + w * 0.2965164;
    c = 0.57 * c + w * 1.0526913;
    return (a + b + c + w * 0.1848) * 0.25;
  };
}

/** Kurze Ereignisse (Tropfen, Knistern) an zufälligen Stellen; `perSecond` im Mittel */
function scatter(out: Float32Array, rate: number, perSecond: number, random: Random, add: Add) {
  const count = Math.round((out.length / rate) * perSecond);
  for (let i = 0; i < count; i++) add(Math.floor(random() * out.length), random());
}
type Add = (at: number, strength: number) => void;

/** `cycles` ganze Schwingungen je Schleife, Ausgabe 0 bis 1 */
const swell = (i: number, rate: number, cycles: number, shift = 0) =>
  0.5 + 0.5 * Math.sin((TAU * cycles * i) / (LOOP * rate) + shift);

const MAKE: Record<Sound, (out: Float32Array, rate: number, random: Random) => void> = {
  noise: (out, rate, random) => {
    const low = lowpass(420, rate);
    const lower = lowpass(420, rate);
    const src = pink(random);
    for (let i = 0; i < out.length; i++) out[i] = lower(low(src()));
  },
  rain: (out, rate, random) => {
    const low = lowpass(6500, rate);
    const rumble = lowpass(350, rate);
    const src = pink(random);
    for (let i = 0; i < out.length; i++) {
      const x = src();
      out[i] = low(x - rumble(x) * 0.8);
    }
    // Einzelne Tropfen: kurz und hell
    scatter(out, rate, 55, random, (at, strength) => {
      const hz = 1400 + strength * 3200;
      const n = Math.floor(rate * 0.012);
      for (let k = 0; k < n && at + k < out.length; k++)
        out[at + k]! += Math.sin((TAU * hz * k) / rate) * Math.exp((-5 * k) / n) * 0.16 * strength;
    });
  },
  waves: (out, rate, random) => {
    const low = lowpass(1100, rate);
    const deep = lowpass(260, rate);
    const src = pink(random);
    for (let i = 0; i < out.length; i++) {
      const x = src();
      // Zwei Wellen je Schleife, die sich überlagern: anrollen, brechen, zurückziehen
      const crest = swell(i, rate, 2) ** 3 + 0.5 * swell(i, rate, 3, 2) ** 4;
      out[i] = deep(x) * 0.8 + low(x) * crest * 1.1;
    }
  },
  wind: (out, rate, random) => {
    const wide = lowpass(900, rate);
    const narrow = lowpass(240, rate);
    const src = pink(random);
    for (let i = 0; i < out.length; i++) {
      const x = src();
      const gust = 0.35 + 0.65 * swell(i, rate, 1) * swell(i, rate, 3, 1);
      out[i] = (wide(x) - narrow(x) * 0.6) * gust * 1.6;
    }
  },
  fire: (out, rate, random) => {
    const low = lowpass(180, rate);
    const src = pink(random);
    for (let i = 0; i < out.length; i++)
      out[i] = low(src()) * (1 + 0.4 * swell(i, rate, 7) * swell(i, rate, 5, 2));
    // Knistern: viele leise, wenige laute Knackser
    scatter(out, rate, 14, random, (at, strength) => {
      const n = Math.floor(rate * (0.002 + 0.006 * random()));
      const loud = 0.75 * strength ** 4 + 0.05;
      for (let k = 0; k < n && at + k < out.length; k++)
        out[at + k]! += (random() * 2 - 1) * Math.exp((-4 * k) / n) * loud;
    });
  },
  night: (out, rate, random) => {
    const low = lowpass(300, rate);
    const src = pink(random);
    for (let i = 0; i < out.length; i++) out[i] = low(src()) * 0.35;
    // Grillen: Triller aus drei Pulsen, jede mit eigener Höhe und eigenem Takt
    for (const [hz, every, loud] of [
      [4300, 1.6, 0.07],
      [4750, 2, 0.045],
      [3900, 16 / 7, 0.035],
    ] as const) {
      const start = random() * every;
      for (let at = start; at < LOOP - 0.3; at += every)
        for (let pulse = 0; pulse < 3; pulse++) {
          const from = Math.floor((at + pulse * 0.055) * rate);
          const n = Math.floor(rate * 0.04);
          for (let k = 0; k < n && from + k < out.length; k++)
            out[from + k]! +=
              Math.sin((TAU * hz * k) / rate) * Math.sin((Math.PI * k) / n) ** 2 * loud;
        }
    }
  },
};
/** Gleicht die gefühlte Lautstärke der Klänge an (Effektivwert) */
const LEVEL: Record<Sound, number> = {
  rain: 0.09,
  waves: 0.1,
  wind: 0.09,
  fire: 0.07,
  night: 0.035,
  noise: 0.12,
};

/** Eine Schleife des Klangs, Werte zwischen -1 und 1 */
export function renderSound(sound: Sound, rate: number, random: Random = Math.random) {
  const length = Math.floor(LOOP * rate);
  const fade = Math.floor(FADE * rate);
  const raw = new Float32Array(length + fade);
  MAKE[sound](raw, rate, random);
  const out = raw.slice(0, length);
  // Der Überhang läuft in den Anfang aus: Ende und Anfang passen nahtlos aneinander
  for (let i = 0; i < fade; i++) {
    const w = i / fade;
    out[i] = raw[i]! * Math.sqrt(w) + raw[length + i]! * Math.sqrt(1 - w);
  }
  let sum = 0;
  for (const x of out) sum += x * x;
  const gain = LEVEL[sound] / Math.sqrt(sum / length);
  for (let i = 0; i < length; i++) out[i] = Math.max(-1, Math.min(1, out[i]! * gain));
  return out;
}
