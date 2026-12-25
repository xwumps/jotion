'use client';

import type { BoardElement } from '@jotion/editor/board';
import { memo, useMemo, type PointerEvent } from 'react';
import { useTranslations } from 'next-intl';
import { boardBounds, inkColor, noteColor } from './element-view';
import { elementBox, grow, unionBox, type Box, type Lookup, type Point } from './geometry';

const W = 176;
const H = 112;

/** Übersichtskarte: alle Elemente als Flächen, der sichtbare Ausschnitt als Rahmen */
export function Minimap({
  elements,
  get,
  visible,
  onJump,
}: {
  elements: BoardElement[];
  get: Lookup;
  visible: Box;
  onJump: (center: Point) => void;
}) {
  const t = useTranslations('boards');
  const content = useMemo(() => boardBounds(elements, get), [elements, get]);
  const box = grow(unionBox(content ? [content, visible] : [visible])!, 20);
  const k = Math.min(W / box.w, H / box.h);
  const ox = (W - box.w * k) / 2;
  const oy = (H - box.h * k) / 2;
  const jump = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onJump({
      x: (e.clientX - r.left - ox) / k + box.x,
      y: (e.clientY - r.top - oy) / k + box.y,
    });
  };
  return (
    <svg
      width={W}
      height={H}
      className="block cursor-pointer touch-none"
      role="img"
      aria-label={t('minimap')}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        jump(e);
      }}
      onPointerMove={(e) => e.buttons && jump(e)}
      data-testid="board-minimap"
    >
      <g transform={`translate(${ox} ${oy}) scale(${k}) translate(${-box.x} ${-box.y})`}>
        <Shapes elements={elements} get={get} />
        <rect
          x={visible.x}
          y={visible.y}
          width={visible.w}
          height={visible.h}
          rx={4 / k}
          fill="var(--accent)"
          fillOpacity={0.08}
          stroke="var(--accent)"
          strokeWidth={1.5 / k}
        />
      </g>
    </svg>
  );
}

const Shapes = memo(function Shapes({ elements, get }: { elements: BoardElement[]; get: Lookup }) {
  return elements.map((el) => {
    const b = elementBox(el, get);
    return (
      <rect
        key={el.id}
        x={b.x}
        y={b.y}
        width={Math.max(b.w, 6)}
        height={Math.max(b.h, 6)}
        fill={
          el.type === 'frame'
            ? 'var(--active)'
            : el.type === 'note'
              ? noteColor(el.color)
              : el.color === 'default'
                ? 'var(--fg-subtle)'
                : inkColor(el.color)
        }
        opacity={el.type === 'line' || el.type === 'pen' ? 0.35 : 0.8}
      />
    );
  });
});
