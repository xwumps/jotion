import type { BoardElement } from '@jotion/editor/board';
import { makeElement } from './board-store';
import { textSize } from './text';

/** Vorlagen für neue Whiteboards */
export const BOARD_TEMPLATES = ['blank', 'mindmap', 'proscons', 'kanban', 'poster'] as const;
export type BoardTemplate = (typeof BOARD_TEMPLATES)[number];

type T = (key: string) => string;

export function templateElements(id: BoardTemplate, t: T): BoardElement[] {
  const out: BoardElement[] = [];
  const add = (type: BoardElement['type'], props: Partial<BoardElement>) => {
    const el = makeElement(type, { ...props, z: out.length + 1 });
    if (type === 'text') Object.assign(el, textSize(el));
    out.push(el);
    return el;
  };
  const link = (from: BoardElement, to: BoardElement, color: BoardElement['color']) =>
    add('line', {
      from: from.id,
      to: to.id,
      x: from.x + from.w / 2,
      y: from.y + from.h / 2,
      x2: to.x + to.w / 2,
      y2: to.y + to.h / 2,
      curve: true,
      arrow: 'none',
      color,
    });
  /** Freier Text, der um cx mittig steht */
  const title = (text: string, cx: number, y: number, props: Partial<BoardElement> = {}) => {
    const el = add('text', { text, size: 'l', y, ...props });
    el.x = cx - el.w / 2;
    return el;
  };

  if (id === 'mindmap') {
    const root = add('shape', {
      shape: 'ellipse',
      x: -130,
      y: -60,
      w: 260,
      h: 120,
      color: 'orange',
      size: 'l',
      text: t('mindmap.topic'),
    });
    const branches = [
      { x: 260, y: -230, color: 'blue' },
      { x: 260, y: 150, color: 'green' },
      { x: -460, y: -230, color: 'purple' },
      { x: -460, y: 150, color: 'pink' },
    ] as const;
    branches.forEach((b, i) => {
      const main = add('shape', {
        shape: 'round',
        ...b,
        w: 200,
        h: 80,
        text: `${t('mindmap.idea')} ${i + 1}`,
      });
      link(root, main, b.color);
      const right = b.x > 0;
      for (const dy of [-60, 60]) {
        const leaf = add('shape', {
          shape: 'round',
          x: right ? b.x + 290 : b.x - 260,
          y: b.y + 14 + dy,
          w: 170,
          h: 52,
          size: 's',
          color: b.color,
          fill: false,
          text: t('mindmap.detail'),
        });
        link(main, leaf, b.color);
      }
    });
  }

  if (id === 'proscons') {
    title(t('proscons.question'), 0, -330, { size: 'xl' });
    const side = (x: number, color: 'green' | 'red', name: string) => {
      add('frame', { x, y: -220, w: 460, h: 480, color, text: t(`proscons.${name}`) });
      [0, 1, 2, 3].forEach((i) =>
        add('note', {
          x: x + 30 + (i % 2) * 210,
          y: -190 + Math.floor(i / 2) * 215,
          w: 190,
          h: 190,
          color,
          text: i === 0 ? t(`proscons.${name}Hint`) : '',
        }),
      );
    };
    side(-490, 'green', 'pro');
    side(30, 'red', 'con');
  }

  if (id === 'kanban') {
    (
      [
        ['todo', 'yellow', 3],
        ['doing', 'blue', 2],
        ['done', 'green', 1],
      ] as const
    ).forEach(([name, color, count], col) => {
      const x = -570 + col * 390;
      add('frame', { x, y: -320, w: 360, h: 640, text: t(`kanban.${name}`) });
      for (let i = 0; i < count; i++)
        add('note', {
          x: x + 20 + (i % 2) * 165,
          y: -300 + Math.floor(i / 2) * 170,
          w: 155,
          h: 155,
          color,
          size: 's',
          text: i === 0 ? t(`kanban.${name}Hint`) : '',
        });
    });
  }

  if (id === 'poster') {
    add('frame', { x: -420, y: -560, w: 840, h: 1120, text: t('poster.name') });
    title(t('poster.title'), 0, -520, { size: 'xl', color: 'orange' });
    const cell = (x: number, y: number, w: number, color: BoardElement['color'], key: string) => {
      add('shape', { shape: 'round', x, y, w, h: 270, color });
      add('text', { x: x + 20, y: y + 16, text: t(`poster.${key}`), color });
      add('text', {
        x: x + 20,
        y: y + 54,
        w: w - 40,
        wrap: true,
        size: 's',
        text: t(`poster.${key}Hint`),
      });
    };
    cell(-390, -420, 380, 'blue', 'what');
    cell(10, -420, 380, 'green', 'terms');
    cell(-390, -130, 780, 'yellow', 'how');
    cell(-390, 160, 380, 'purple', 'example');
    cell(10, 160, 380, 'red', 'pitfalls');
    title(t('poster.footer'), 0, 470, { size: 'm', color: 'gray' });
  }
  return out;
}
