import { describe, expect, it } from 'vitest';
import { layoutMindmap, toMindmap, wrap, type MindNode } from './mindmap';
import type { DocJson } from './slides';

const text = (t: string): DocJson[] => [{ type: 'text', text: t }];
const p = (t: string): DocJson => ({ type: 'paragraph', content: text(t) });
const h = (level: number, t: string): DocJson => ({
  type: 'heading',
  attrs: { level, id: `h-${t}` },
  content: text(t),
});
const li = (t: string, ...more: DocJson[]): DocJson => ({
  type: 'listItem',
  content: [p(t), ...more],
});
const ul = (...content: DocJson[]): DocJson => ({ type: 'bulletList', content });
const show = (n: MindNode): unknown =>
  n.children.length ? { [n.text]: n.children.map(show) } : n.text;

describe('Mindmap', () => {
  it('baut Äste aus Überschriften, Listen und Toggles', () => {
    const map = toMindmap(
      {
        content: [
          p('Einleitung'),
          h(1, 'Licht'),
          p('Fließtext'),
          ul(li('Blatt', ul(li('Chlorophyll'))), li('Wasser')),
          h(3, 'Tief'),
          h(2, 'Dunkel'),
          {
            type: 'taskList',
            content: [{ type: 'taskItem', attrs: { checked: true }, content: [p('Zucker')] }],
          },
          h(1, 'Ende'),
          {
            type: 'details',
            content: [
              { type: 'detailsSummary', content: text('Mehr') },
              { type: 'detailsContent', content: [ul(li('x'))] },
            ],
          },
        ],
      },
      'Fotosynthese',
    );
    expect(show(map)).toEqual({
      Fotosynthese: [
        { Licht: [{ Blatt: ['Chlorophyll'] }, 'Wasser', 'Tief', { Dunkel: ['Zucker'] }] },
        { Ende: [{ Mehr: ['x'] }] },
      ],
    });
    expect(map.children[0]!.blockId).toBe('h-Licht');
    expect(map.children[0]!.children[3]!.children[0]!.done).toBe(true);
  });

  it('nimmt Fließtext, wenn es keine Gliederung gibt', () => {
    expect(show(toMindmap({ content: [p('Eins'), p(''), p('Zwei')] }, 'T'))).toEqual({
      T: ['Eins', 'Zwei'],
    });
    expect(toMindmap({}, 'Leer').children).toEqual([]);
  });

  it('ordnet ohne Überschneidung an, zugeklappte Äste fehlen', () => {
    const list = Array.from({ length: 7 }, (_, i) => h(1, `Ast ${i}`)).flatMap((x) => [
      x,
      ul(
        li('eins'),
        li('zwei mit etwas mehr Text, der bestimmt in eine zweite Zeile umbricht'),
        li('drei'),
      ),
    ]);
    const map = toMindmap({ content: list }, 'Viele Äste');
    const { nodes, box } = layoutMindmap(map, new Set());
    expect(nodes).toHaveLength(1 + 7 * 4);
    expect(new Set(nodes.filter((n) => n.depth === 1).map((n) => n.side)).size).toBe(2);
    for (const a of nodes)
      for (const b of nodes)
        if (a !== b)
          expect(
            a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
            `${a.node.text} / ${b.node.text}`,
          ).toBe(true);
    expect(box.w).toBeGreaterThan(0);
    expect(layoutMindmap(map, new Set(['h-Ast 0'])).nodes).toHaveLength(1 + 7 * 4 - 3);
  });

  it('bricht lange Wörter um', () => {
    expect(wrap('x'.repeat(100), 2).lines.length).toBeGreaterThan(2);
    expect(wrap('kurz', 1).lines).toEqual(['kurz']);
  });

  it('legt auf schmalen Bildschirmen alles nach rechts', () => {
    const root = toMindmap({ type: 'doc', content: [h(1, 'A'), h(1, 'B'), h(1, 'C')] }, 'Seite');
    const sides = (one: boolean) => layoutMindmap(root, new Set(), one).nodes.map((n) => n.side);
    expect(sides(false)).toContain(-1);
    expect(sides(true)).not.toContain(-1);
  });
});
