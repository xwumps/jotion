import { describe, expect, it } from 'vitest';
import { filterCommands } from './components/editor/commands';

const de: Record<string, string> = { red: 'Rot', blue: 'Blau', default: 'Standard' };
const label = (id: string) => {
  const m = /^(color|bg)-(\w+)$/.exec(id);
  if (m) return m[1] === 'bg' ? `${de[m[2]!] ?? m[2]} (Hintergrund)` : (de[m[2]!] ?? m[2]!);
  return id;
};

describe('Slash-Menü: Farben wie in Notion', () => {
  it('"/rot" findet Textfarbe und Hintergrund', () => {
    const ids = filterCommands('rot', label).map((c) => c.id);
    expect(ids).toContain('color-red');
    expect(ids).toContain('bg-red');
  });
  it('wortweise Suche: "blau hintergrund" und "blue background"', () => {
    expect(filterCommands('blau hintergrund', label).map((c) => c.id)).toEqual(['bg-blue']);
    expect(filterCommands('blue background', label).map((c) => c.id)).toEqual(['bg-blue']);
  });
  it('"farbe" listet alle 20 Farbbefehle', () => {
    const ids = filterCommands('farbe', label).map((c) => c.id);
    expect(ids.filter((i) => /^(color|bg)-/.test(i))).toHaveLength(20);
  });
});
