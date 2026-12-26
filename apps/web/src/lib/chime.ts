/** Einer für die ganze Sitzung: iOS erlaubt Ton nur, wenn er beim Tippen entstanden ist */
let ctx: AudioContext | null = null;

/** In einer Tipp-Geste aufrufen, damit der spätere Ton auch auf dem Handy zu hören ist */
export function primeChime(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* ohne Ton bleibt der Hinweis */
  }
}

/** Kurzer Zweiklang, damit das Ende auch in einem anderen Tab auffällt */
export function chime(): void {
  primeChime();
  if (!ctx) return;
  for (const [i, freq] of [660, 880].entries()) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = ctx.currentTime + i * 0.22;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.2, at + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.5);
  }
}
