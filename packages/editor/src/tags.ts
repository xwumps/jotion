/**
 * Tags wie in Obsidian: #schule, #schule/mathe. Sie sind gewöhnlicher Text und werden beim Lesen
 * erkannt; so überstehen sie Kopieren, Export und Import ohne eigenen Knoten. Hier steht die eine
 * Regel dafür, die Editor (Einfärben) und Server (Tabelle page_tags) gemeinsam nutzen.
 */

/** Platzhalter für Code, Links und andere Elemente im Fließtext: davor und darin gibt es keine Tags */
export const NOT_TEXT = '\uFFFC';
export const noTagMark = (name: string): boolean => name === 'code' || name === 'link';

const MAX_TAG = 100;
// Davor Zeilenanfang, Leerraum, öffnende Klammer, Anführungszeichen, Komma: nicht "C#" oder ein Anker in einer Adresse
const TAG = /(?<=^|[\s([,;"„“'])#([\p{L}\p{N}\p{M}_/-]+)/gu;
/** #fff, #a1b2c3 und #a1b2c3ff sind Farben */
const HEX = /^(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export interface FoundTag {
  /** Ohne Raute, wie geschrieben */
  label: string;
  /** Position der Raute */
  from: number;
  to: number;
}

export function findTags(text: string): FoundTag[] {
  if (!text.includes('#')) return [];
  const out: FoundTag[] = [];
  for (const m of text.matchAll(TAG)) {
    const raw = m[1]!.replace(/[-/]+$/, '');
    const label = raw
      .replace(/\/{2,}/g, '/')
      .replace(/^\//, '')
      .normalize('NFC');
    // Nur Ziffern: "Platz #1", "#2024"
    if (label.length > MAX_TAG || HEX.test(label) || !/[\p{L}]/u.test(label)) continue;
    out.push({ label, from: m.index, to: m.index + 1 + raw.length });
  }
  return out;
}
