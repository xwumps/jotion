import { useEffect, useSyncExternalStore } from 'react';
import { renderSound, SOUNDS, type Sound } from './soundscape';

/** Klänge zum Konzentrieren: Mischung im Browser gemerkt, gespielt wird im offenen Tab. */
export type Mix = Partial<Record<Sound, number>>;
interface Ambient {
  /** Lautstärke 0 bis 1 je Klang */
  mix: Mix;
  /** Mit der Fokus-Phase starten und stoppen */
  follow: boolean;
  playing: boolean;
}

export const MIXES = {
  storm: { rain: 0.7, fire: 0.6 },
  beach: { waves: 0.8, wind: 0.35 },
  camp: { fire: 0.8, night: 0.6, wind: 0.2 },
  deep: { noise: 0.7 },
} satisfies Record<string, Mix>;

const KEY = 'jotion:ambient';
const DEFAULT: Ambient = { mix: {}, follow: true, playing: false };
let state: Ambient | null = null;
const listeners = new Set<() => void>();

function read(): Ambient {
  if (typeof window === 'undefined') return DEFAULT;
  if (state) return state;
  state = DEFAULT;
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<Ambient> | null;
    if (v && typeof v === 'object') {
      const mix: Mix = {};
      for (const s of SOUNDS) {
        const n = (v.mix as Mix | undefined)?.[s];
        if (typeof n === 'number' && n > 0 && n <= 1) mix[s] = n;
      }
      state = { mix, follow: v.follow !== false, playing: false };
    }
  } catch {
    /* unlesbar: von vorn */
  }
  return state;
}

function set(patch: Partial<Ambient>) {
  state = { ...read(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ mix: state.mix, follow: state.follow }));
  } catch {
    /* gilt dann nur bis zum Neuladen */
  }
  apply(state);
  for (const l of listeners) l();
}

// ---------------------------------------------------------------- Ton

let ctx: AudioContext | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
const layers = new Map<Sound, GainNode>();
const SMOOTH = 0.35;

function layer(audio: AudioContext, sound: Sound): GainNode {
  const known = layers.get(sound);
  if (known) return known;
  const data = renderSound(sound, audio.sampleRate);
  const buffer = audio.createBuffer(1, data.length, audio.sampleRate);
  buffer.copyToChannel(data, 0);
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = audio.createGain();
  gain.gain.value = 0;
  source.connect(gain).connect(audio.destination);
  source.start();
  layers.set(sound, gain);
  return gain;
}

/** Nach dem Neuladen erlaubt der Browser Ton erst wieder nach einer Eingabe */
function resume() {
  void ctx?.resume().catch(() => undefined);
}

function apply({ mix, playing }: Ambient) {
  clearTimeout(idle);
  if (playing) {
    try {
      ctx ??= new AudioContext();
    } catch {
      return;
    }
    if (ctx.state !== 'running') {
      resume();
      window.addEventListener('pointerdown', resume, { once: true });
    }
  }
  if (!ctx) return;
  for (const sound of SOUNDS) {
    const level = playing ? (mix[sound] ?? 0) : 0;
    if (!level && !layers.has(sound)) continue;
    // Quadratisch: Der Regler fühlt sich gleichmäßig an
    layer(ctx, sound).gain.setTargetAtTime(level * level * 3, ctx.currentTime, SMOOTH);
  }
  // Nach dem Ausblenden schläft der Ton, damit er keinen Strom kostet
  if (!playing) idle = setTimeout(() => void ctx?.suspend(), SMOOTH * 6000);
}

// ---------------------------------------------------------------- Bedienung

const loud = (mix: Mix) => Object.values(mix).some((v) => v > 0);

export const ambient = {
  toggle: () => {
    const { playing, mix } = read();
    // Noch nichts gemischt: mit etwas Schönem anfangen
    set({ playing: !playing, ...(!playing && !loud(mix) && { mix: MIXES.storm }) });
  },
  setMix: (mix: Mix) => set({ mix, playing: true }),
  setLevel: (sound: Sound, level: number) => {
    const mix = { ...read().mix, [sound]: level };
    if (!level) delete mix[sound];
    set({ mix, playing: loud(mix) });
  },
  setFollow: (follow: boolean) => set({ follow }),
};

export const useAmbient = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    read,
    () => DEFAULT,
  );

/** Startet die gemerkte Mischung mit der Fokus-Phase und blendet sie danach aus */
export function useFollowFocus(running: boolean) {
  useEffect(() => {
    if (!running || !read().follow || !loud(read().mix)) return;
    set({ playing: true });
    return () => {
      if (read().follow) set({ playing: false });
    };
  }, [running]);
}
