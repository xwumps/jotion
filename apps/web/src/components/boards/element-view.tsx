'use client';

import type { BoardColor, BoardElement } from '@jotion/editor/board';
import type { PageSummaryDto } from '@jotion/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { memo, useMemo } from 'react';
import { apiGet } from '@/lib/api-client';
import { OPTION_HEX } from '@/lib/option-colors';
import {
  center,
  centerPath,
  elementBox,
  grow,
  lineGeometry,
  strokeOutline,
  strokeWidth,
  unionBox,
  type LineGeometry,
  type Lookup,
  type Point,
} from './geometry';
import { layoutText, LINE_HEIGHT, truncate } from './text';

/** Farbe für Striche, Linien, Ränder und Text */
export const inkColor = (c: BoardColor) => (c === 'default' ? 'var(--fg)' : `var(--c-${c})`);
/** Textmarker: Gelb leuchtet, statt wie die Schriftfarbe ins Braune zu gehen */
export const markerColor = (c: BoardColor) =>
  c === 'default' ? 'var(--c-gray)' : c === 'yellow' ? '#ffcc00' : inkColor(c);
export const noteColor = (c: BoardColor) => `var(--bn-${c})`;
const softColor = (c: BoardColor) => (c === 'default' ? 'var(--bg-elevated)' : `var(--cb-${c})`);
export const textColor = (el: BoardElement) =>
  el.type === 'note' && el.color !== 'default'
    ? 'var(--bn-text)'
    : el.type === 'text'
      ? inkColor(el.color)
      : 'var(--fg)';

interface Props {
  el: BoardElement;
  /** Verlauf einer Linie (hängt von den Elementen an ihren Enden ab) */
  line?: LineGeometry;
  /** Weit herausgezoomt: Text ist unlesbar und wird weggelassen */
  tiny?: boolean;
  editing?: boolean;
  faded?: boolean;
}

/** Zeichnet ein Element als SVG; Grundlage für Board, Vorschau, Druck und Export */
export const ElementView = memo(function ElementView({ el, line, tiny, editing, faded }: Props) {
  const drawText = !tiny && !editing;
  return (
    <g data-el={el.id} data-type={el.type} opacity={faded ? 0.25 : undefined}>
      {el.type === 'pen' ? (
        <PenView el={el} />
      ) : el.type === 'line' ? (
        line && <LineView el={el} g={line} />
      ) : el.type === 'page' ? (
        <PageCard el={el} tiny={tiny} />
      ) : (
        <>
          <Body el={el} />
          {el.type === 'frame'
            ? drawText && <FrameTitle el={el} />
            : el.text && drawText && el.type !== 'image' && <TextView el={el} />}
        </>
      )}
    </g>
  );
});

function Body({ el }: { el: BoardElement }) {
  const { x, y, w, h } = el;
  switch (el.type) {
    case 'note':
      return (
        <>
          <rect x={x + 1} y={y + 3} width={w} height={h} rx={6} fill="#000" opacity={0.12} />
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx={6}
            fill={noteColor(el.color)}
            stroke={el.color === 'default' ? 'var(--border)' : 'none'}
          />
        </>
      );
    case 'shape': {
      const style = {
        fill: el.fill ? softColor(el.color) : 'transparent',
        stroke: inkColor(el.color),
        strokeWidth: 2,
      };
      if (el.shape === 'ellipse')
        return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...style} />;
      if (el.shape === 'diamond')
        return (
          <path
            d={`M${x + w / 2} ${y}L${x + w} ${y + h / 2}L${x + w / 2} ${y + h}L${x} ${y + h / 2}Z`}
            strokeLinejoin="round"
            {...style}
          />
        );
      return (
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={el.shape === 'round' ? Math.min(16, w / 4, h / 4) : 2}
          {...style}
        />
      );
    }
    case 'image':
      return (
        <image
          href={el.src}
          x={x}
          y={y}
          width={w}
          height={h}
          preserveAspectRatio="none"
          style={{ clipPath: 'inset(0 round 8px)' }}
        />
      );
    case 'frame':
      return (
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={10}
          fill={el.color === 'default' ? 'var(--bg)' : softColor(el.color)}
          fillOpacity={el.color === 'default' ? 1 : 0.55}
          stroke={el.color === 'default' ? 'var(--border)' : inkColor(el.color)}
          strokeOpacity={el.color === 'default' ? 1 : 0.35}
          strokeWidth={1.5}
        />
      );
    default:
      return null;
  }
}

function FrameTitle({ el }: { el: BoardElement }) {
  const t = useTranslations('boards');
  return (
    <text
      x={el.x + 2}
      y={el.y - 9}
      fontSize={14}
      fontWeight={600}
      fill={el.color === 'default' ? 'var(--fg-muted)' : inkColor(el.color)}
    >
      {truncate(el.text || t('tools.frame'), Math.max(40, el.w), 14, true)}
    </text>
  );
}

function TextView({ el }: { el: BoardElement }) {
  const { lines, font } = layoutText(el);
  const lh = font * LINE_HEIGHT;
  const free = el.type === 'text';
  const c = center(el);
  const top = free ? el.y : c.y - (lines.length * lh) / 2;
  return (
    <text
      fontSize={font}
      fill={textColor(el)}
      textAnchor={free ? 'start' : 'middle'}
      style={{ whiteSpace: 'pre' }}
    >
      {lines.map((l, i) => (
        <tspan key={i} x={free ? el.x : c.x} y={top + i * lh + lh / 2 + font * 0.35}>
          {l || ' '}
        </tspan>
      ))}
    </text>
  );
}

function PenView({ el }: { el: BoardElement }) {
  const width = strokeWidth(el);
  const d = useMemo(
    () => (el.marker ? centerPath(el.pts ?? []) : strokeOutline(el.pts ?? [], width)),
    [el.pts, el.marker, width],
  );
  return (
    <path
      d={d}
      transform={`translate(${el.x} ${el.y})`}
      {...(el.marker
        ? {
            fill: 'none',
            stroke: markerColor(el.color),
            strokeWidth: width,
            strokeLinecap: 'round' as const,
            strokeLinejoin: 'round' as const,
            opacity: 0.42,
          }
        : { fill: inkColor(el.color) })}
    />
  );
}

function LineView({ el, g }: { el: BoardElement; g: LineGeometry }) {
  const width = strokeWidth(el);
  const color = inkColor(el.color);
  const head = 7 + width * 2.6;
  const arrow = (tip: Point, from: Point) => {
    const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
    const p = (side: number) =>
      `${tip.x - head * Math.cos(angle + side * 0.5)} ${tip.y - head * Math.sin(angle + side * 0.5)}`;
    return `M${p(1)}L${tip.x} ${tip.y}L${p(-1)}`;
  };
  const d = g.c
    ? `M${g.a.x} ${g.a.y}C${g.c[0].x} ${g.c[0].y} ${g.c[1].x} ${g.c[1].y} ${g.b.x} ${g.b.y}`
    : `M${g.a.x} ${g.a.y}L${g.b.x} ${g.b.y}`;
  const style = {
    fill: 'none',
    stroke: color,
    strokeWidth: width,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <>
      <path d={d} {...style} strokeDasharray={el.dash ? `${width * 2} ${width * 3}` : undefined} />
      {el.arrow !== 'none' && <path d={arrow(g.b, g.c?.[1] ?? g.a)} {...style} />}
      {el.arrow === 'both' && <path d={arrow(g.a, g.c?.[0] ?? g.b)} {...style} />}
    </>
  );
}

const DOC_ICON =
  'M6 2a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6H6Zm0 2h7v5h5v11H6V4Zm2 8v2h8v-2H8Zm0 4v2h5v-2H8Z';

function PageCard({ el, tiny }: { el: BoardElement; tiny?: boolean }) {
  const t = useTranslations('boards');
  const te = useTranslations('editor');
  const summary = useQuery({
    queryKey: ['pageSummary', el.pageId],
    queryFn: () => apiGet<PageSummaryDto>(`/pages/${el.pageId}/summary`),
    enabled: !!el.pageId,
    retry: false,
  });
  const s = summary.data;
  const icon = s?.icon;
  const title = summary.isError ? te('noAccess') : s ? s.title || te('untitled') : '…';
  const cy = el.y + el.h / 2;
  const size = 26;
  const ix = el.x + 16;
  const iy = cy - size / 2;
  const tx = ix + size + 12;
  return (
    <>
      <rect x={el.x + 1} y={el.y + 2} width={el.w} height={el.h} rx={10} opacity={0.08} />
      <rect
        x={el.x}
        y={el.y}
        width={el.w}
        height={el.h}
        rx={10}
        fill={softColor(el.color)}
        stroke={el.color === 'default' ? 'var(--border)' : inkColor(el.color)}
        strokeOpacity={el.color === 'default' ? 1 : 0.4}
        strokeWidth={1.5}
      />
      {!tiny && (
        <>
          {icon?.type === 'emoji' ? (
            <text x={ix + size / 2} y={cy + size * 0.34} fontSize={size * 0.9} textAnchor="middle">
              {icon.value}
            </text>
          ) : icon?.type === 'file' ? (
            <image href={`/api/files/${icon.fileId}`} x={ix} y={iy} width={size} height={size} />
          ) : (
            <path
              d={icon?.type === 'icon' ? icon.path : DOC_ICON}
              transform={`translate(${ix} ${iy}) scale(${size / 24})`}
              fill={
                icon?.type === 'icon' && icon.color !== 'default'
                  ? OPTION_HEX[icon.color]
                  : 'var(--fg-subtle)'
              }
            />
          )}
          <text
            x={tx}
            y={cy + (el.h >= 56 ? -3 : 5)}
            fontSize={15}
            fontWeight={600}
            fill="var(--fg)"
          >
            {truncate(title, el.x + el.w - 14 - tx, 15, true)}
          </text>
          {el.h >= 56 && (
            <text x={tx} y={cy + 16} fontSize={12} fill="var(--fg-subtle)">
              {s?.deleted ? te('inTrash') : t('pageCard')}
            </text>
          )}
        </>
      )}
    </>
  );
}

/** Ganzes Board als unbewegtes Bild (Übersicht, Versionen, Druck) */
export function BoardPicture({
  elements,
  className,
  tiny,
}: {
  elements: BoardElement[];
  className?: string;
  tiny?: boolean;
}) {
  const { box, get } = useMemo(() => {
    const byId = new Map(elements.map((e) => [e.id, e]));
    const lookup: Lookup = (id) => byId.get(id);
    return { box: boardBounds(elements, lookup), get: lookup };
  }, [elements]);
  if (!box) return null;
  return (
    <svg
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{ fontFamily: 'inherit' }}
      aria-hidden
      data-testid="board-picture"
    >
      {elements.map((el) => (
        <ElementView
          key={el.id}
          el={el}
          line={el.type === 'line' ? lineGeometry(el, get) : undefined}
          tiny={tiny && box.w > 6000}
        />
      ))}
    </svg>
  );
}

/** Grenzen aller Elemente samt Strichbreite und Rahmentiteln */
export function boardBounds(elements: BoardElement[], get: Lookup, pad = 24) {
  const u = unionBox(
    elements.map((el) => {
      const b = elementBox(el, get);
      if (el.type === 'pen' || el.type === 'line') return grow(b, strokeWidth(el));
      return el.type === 'frame' ? { ...b, y: b.y - 28, h: b.h + 28 } : b;
    }),
  );
  return u && grow(u, pad);
}
