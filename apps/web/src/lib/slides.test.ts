import { describe, expect, it } from 'vitest';
import { toSlides, type DocJson } from './slides';

const p = (text?: string): DocJson => ({
  type: 'paragraph',
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});
const h = (level: number, text: string): DocJson => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
});
const hr: DocJson = { type: 'horizontalRule' };
const toggle = (title: string, ...body: DocJson[]): DocJson => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: [{ type: 'text', text: title }] },
    { type: 'detailsContent', content: body },
  ],
});

describe('toSlides', () => {
  it('teilt an Trennlinien und Überschriften 1 und 2, ohne leere Folien', () => {
    const slides = toSlides({
      content: [p('Vorab'), h(1, 'Eins'), p('a'), h(3, 'klein'), hr, h(2, 'Zwei'), p(), hr, p()],
    });
    expect(slides.map((s) => s.title)).toEqual(['Vorab', 'Eins', 'Zwei']);
    expect(slides[1]!.nodes).toHaveLength(3);
    expect(slides[2]!.nodes).toHaveLength(1);
  });

  it('nimmt Notizen aus der Folie heraus, andere Toggles bleiben', () => {
    const [s] = toSlides({
      content: [h(1, 'Eins'), toggle('Notizen:', p('Pause'), p('Frage')), toggle('Mehr', p('x'))],
    });
    expect(s!.notes).toBe('Pause\nFrage');
    expect(s!.nodes.map((n) => n.type)).toEqual(['heading', 'details']);
  });

  it('leere Seite ergibt keine Folien', () => {
    expect(toSlides({ content: [p()] })).toEqual([]);
    expect(toSlides({})).toEqual([]);
  });
});
