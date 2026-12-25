'use client';

import { useId, useRef, useState } from 'react';
import { useWidth } from '../../school/use-school';

export interface TrendPoint {
  day: string;
  value: number;
  /** Zweite Zeile im Hinweis, z. B. die einzelne Note */
  note?: string;
}

const x0 = 28;
const right = 44;
const top = 12;
const bottom = 22;
const time = (d: string) => Date.parse(`${d}T00:00:00Z`);

/**
 * Ruhige Verlaufskurve als SVG: eine Linie, einzelne Werte als Punkte dahinter, eine Ziellinie.
 * Zeiger oder Finger zeigen den nächsten Tag. `inverted`: kleiner ist besser und steht oben.
 */
export function TrendChart({
  line,
  dots = [],
  target,
  range,
  inverted,
  color,
  format,
  formatDay,
  label,
  height = 180,
}: {
  line: TrendPoint[];
  dots?: TrendPoint[];
  target?: number | null;
  /** Äußerste mögliche Werte; gezeigt wird der Bereich um die Daten */
  range: [number, number];
  inverted?: boolean;
  color: string;
  format: (v: number) => string;
  formatDay: (day: string) => string;
  label: string;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref) ?? 0;
  const gradient = useId();
  const [hover, setHover] = useState<number | null>(null);

  const values = [...line, ...dots].map((p) => p.value).concat(target ?? []);
  const lo = Math.max(range[0], Math.floor(Math.min(...values) - 0.3));
  const hi = Math.min(range[1], Math.ceil(Math.max(...values) + 0.3));
  const days = [...line, ...dots].map((p) => time(p.day));
  const from = Math.min(...days);
  const to = Math.max(...days);
  const w = Math.max(0, width - x0 - right);
  const h = height - top - bottom;
  const x = (day: string) => x0 + (to > from ? ((time(day) - from) / (to - from)) * w : w / 2);
  const y = (v: number) => {
    const share = hi > lo ? (v - lo) / (hi - lo) : 0.5;
    return top + (inverted ? share : 1 - share) * h;
  };
  const step = Math.max(1, Math.ceil((hi - lo) / 5));
  const ticks: number[] = [];
  for (let v = Math.ceil(lo); v <= hi; v += step) ticks.push(v);
  const path = line.map((p, i) => `${i ? 'L' : 'M'}${x(p.day)},${y(p.value)}`).join('');
  const last = line.at(-1);
  const active = hover === null ? null : line[hover];

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && last && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          onPointerMove={(e) => {
            const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
            let best = 0;
            line.forEach((p, i) => {
              if (Math.abs(x(p.day) - px) < Math.abs(x(line[best]!.day) - px)) best = i;
            });
            setHover(best);
          }}
          onPointerLeave={() => setHover(null)}
          className="block touch-pan-y"
        >
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.16" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={x0} x2={x0 + w} y1={y(v)} y2={y(v)} stroke="var(--border)" />
              <text
                x={x0 - 8}
                y={y(v)}
                dy="0.32em"
                textAnchor="end"
                className="fill-fg-subtle text-[11px] tabular-nums"
              >
                {v}
              </text>
            </g>
          ))}
          {to > from && (
            <>
              <text x={x0} y={height - 5} className="fill-fg-subtle text-[11px]">
                {formatDay(new Date(from).toISOString().slice(0, 10))}
              </text>
              <text
                x={x0 + w}
                y={height - 5}
                textAnchor="end"
                className="fill-fg-subtle text-[11px]"
              >
                {formatDay(new Date(to).toISOString().slice(0, 10))}
              </text>
            </>
          )}
          {line.length > 1 && (
            <path
              d={`${path}L${x(last.day)},${top + h}L${x(line[0]!.day)},${top + h}Z`}
              fill={`url(#${gradient})`}
            />
          )}
          {target != null && (
            <line
              x1={x0}
              x2={x0 + w}
              y1={y(target)}
              y2={y(target)}
              stroke="var(--fg-muted)"
              strokeWidth="1"
              strokeDasharray="3 4"
            />
          )}
          {dots.map((p, i) => (
            <circle key={i} cx={x(p.day)} cy={y(p.value)} r="4" fill={color} opacity="0.32" />
          ))}
          <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
          {active && (
            <line
              x1={x(active.day)}
              x2={x(active.day)}
              y1={top}
              y2={top + h}
              stroke="var(--fg-subtle)"
            />
          )}
          <circle
            cx={x((active ?? last).day)}
            cy={y((active ?? last).value)}
            r="4.5"
            fill={color}
            stroke="var(--bg)"
            strokeWidth="2"
          />
          {!active && (
            <text
              x={x(last.day) + 9}
              y={y(last.value)}
              dy="0.32em"
              className="fill-fg text-[12px] font-medium tabular-nums"
            >
              {format(last.value)}
            </text>
          )}
        </svg>
      )}
      {active && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-bg-elevated px-2.5 py-1.5 text-[12px] shadow-popover"
          style={{ left: Math.min(width - 70, Math.max(70, x(active.day))) }}
        >
          <span className="font-medium tabular-nums">{format(active.value)}</span>
          <span className="ml-2 text-fg-muted">{formatDay(active.day)}</span>
          {active.note && <span className="block text-fg-muted">{active.note}</span>}
        </div>
      )}
    </div>
  );
}

/** Kleine Verlaufslinie ohne Achsen für Karten */
export function Sparkline({
  values,
  inverted,
  color,
}: {
  values: number[];
  inverted?: boolean;
  color: string;
}) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo;
  const points = values.map((v, i) => {
    const share = span ? (v - lo) / span : 0.5;
    return [(i / (values.length - 1)) * 92 + 4, (inverted ? share : 1 - share) * 24 + 4] as const;
  });
  const [ex, ey] = points.at(-1)!;
  return (
    <svg viewBox="0 0 100 32" className="h-8 w-[100px]" aria-hidden>
      <polyline
        points={points.map((p) => p.join(',')).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={ex} cy={ey} r="3" fill={color} />
    </svg>
  );
}
