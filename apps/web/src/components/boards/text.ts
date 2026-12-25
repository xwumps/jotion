import type { BoardElement } from '@jotion/editor/board';

/** Text auf dem Whiteboard: selbst umbrochen, damit er auf jedem Gerät und im Export gleich sitzt. */

export const FONT_SIZE = { s: 14, m: 18, l: 28, xl: 44 } as const;
export const LINE_HEIGHT = 1.35;
const MIN_FONT = 7;
/** Text ohne feste Breite bricht hier um */
export const TEXT_MAX_WIDTH = 520;

export type Measure = (text: string, font: number, bold: boolean) => number;

let ctx: CanvasRenderingContext2D | null = null;
let family = '';
const widths = new Map<string, number>();

/** Breite in Pixeln; gemessen wird bei 100 px und dann umgerechnet */
export const measureText: Measure = (text, font, bold) => {
  if (!text) return 0;
  const key = bold ? `b${text}` : `n${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    ctx ??= document.createElement('canvas').getContext('2d');
    family ||= getComputedStyle(document.body).fontFamily;
    if (!ctx) return text.length * font * 0.55;
    ctx.font = `${bold ? 600 : 400} 100px ${family}`;
    w = ctx.measureText(text).width;
    if (widths.size > 20_000) widths.clear();
    widths.set(key, w);
  }
  return (w * font) / 100;
};

export function wrapText(
  text: string,
  maxWidth: number,
  font: number,
  bold = false,
  measure: Measure = measureText,
): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(?<=\s)/)) {
      if (measure((line + word).trimEnd(), font, bold) <= maxWidth) {
        line += word;
        continue;
      }
      if (line) out.push(line.trimEnd());
      line = word;
      // Einzelnes Wort breiter als der Platz: hart umbrechen
      while (measure(line.trimEnd(), font, bold) > maxWidth && line.length > 1) {
        let n = line.length - 1;
        while (n > 1 && measure(line.slice(0, n), font, bold) > maxWidth) n--;
        out.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

export interface TextLayout {
  lines: string[];
  font: number;
}

/** Größte Schrift bis `font`, mit der der Text in den Kasten passt */
export function fitText(
  text: string,
  w: number,
  h: number,
  font: number,
  measure: Measure = measureText,
): TextLayout {
  for (let size = font; ; size = Math.max(MIN_FONT, size - Math.max(1, size * 0.08))) {
    const lines = wrapText(text, Math.max(8, w), size, false, measure);
    const longest = text
      .split(/\s+/)
      .reduce((m, word) => Math.max(m, measure(word, size, false)), 0);
    const fits = lines.length * size * LINE_HEIGHT <= h && longest <= w;
    if (fits || size <= MIN_FONT) return { lines, font: size };
  }
}

/** Platz für Text in Zetteln und Formen (Rauten und Ellipsen haben innen weniger) */
export function textArea(el: BoardElement): { w: number; h: number } {
  const k = el.shape === 'diamond' ? 0.5 : el.shape === 'ellipse' ? 0.72 : 1;
  const pad = el.type === 'note' ? 16 : 10;
  return { w: Math.max(8, el.w * k - pad * 2), h: Math.max(8, el.h * k - pad * 2) };
}

/** Aufteilung für Zettel und Formen (eingepasst) oder freien Text (wächst) */
export function layoutText(el: BoardElement): TextLayout {
  const font = FONT_SIZE[el.size];
  if (el.type === 'text')
    return { lines: wrapText(el.text, el.wrap ? el.w : TEXT_MAX_WIDTH, font), font };
  const area = textArea(el);
  return fitText(el.text, area.w, area.h, font);
}

/** Maße eines freien Texts nach dem Tippen oder Ändern der Größe */
export function textSize(el: BoardElement): { w: number; h: number } {
  const { lines, font } = layoutText(el);
  const w = el.wrap
    ? el.w
    : Math.max(12, ...lines.map((l) => Math.ceil(measureText(l, font, false)) + 2));
  return { w, h: Math.ceil(lines.length * font * LINE_HEIGHT) };
}

export function truncate(text: string, maxWidth: number, font: number, bold: boolean): string {
  if (measureText(text, font, bold) <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && measureText(`${s}…`, font, bold) > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}
