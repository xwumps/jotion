'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { monthEnd } from '@jotion/shared';
import { useWidth } from '../../school/use-school';
import { GREEN, type MoneyFormat } from './use-money';

const top = 10;
const bottom = 22;
/** Runde Schritte für die Achse: 1, 2 oder 5 mal eine Zehnerpotenz, in Cent */
function steps(max: number): number[] {
  const rough = Math.max(100, max / 3);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/**
 * Aufsummierte Ausgaben im Monat: kräftig dieser, grau der davor, gestrichelt das Budget.
 * Zeiger oder Finger zeigen beide Werte des Tages.
 */
export function PaceChart({
  curve,
  previous,
  budget,
  month,
  before,
  fmt,
  height = 170,
}: {
  curve: number[];
  previous: number[];
  budget: number | null;
  month: string;
  before: string;
  fmt: MoneyFormat;
  height?: number;
}) {
  const t = useTranslations('money');
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref) ?? 0;
  const [hover, setHover] = useState<number | null>(null);
  // Immer bis zum Monatsende, auch wenn der laufende Monat länger ist als der davor
  const days = Math.max(Number(monthEnd(month).slice(8)), previous.length);
  const peak = Math.max(0, ...curve, ...previous);
  // Ein weit entferntes Budget drückte die Kurven platt, dann bleibt es bei der Zahl daneben
  const line = budget && budget <= peak * 2.5 ? budget : null;
  const ticks = steps(Math.max(peak, line ?? 0, 100));
  const max = ticks.at(-1)!;
  const x0 = Math.max(...ticks.map((v) => fmt.whole(v).length)) * 6.4 + 8;
  const w = Math.max(0, width - x0 - 8);
  const h = height - top - bottom;
  const x = (i: number) => x0 + (i / (days - 1)) * w;
  const y = (v: number) => top + (1 - Math.max(0, v) / max) * h;
  const path = (list: number[]) =>
    list.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const last = curve.length - 1;
  const series = [
    { name: fmt.monthName(month), color: GREEN, value: hover === null ? undefined : curve[hover] },
    {
      name: fmt.monthName(before),
      color: 'var(--fg-subtle)',
      value: hover === null ? undefined : previous[hover],
    },
  ];
  return (
    <figure className="min-w-0">
      <div ref={ref} className="relative w-full select-none" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={t('paceLabel', {
              month: fmt.monthName(month),
              amount: fmt.money(curve.at(-1) ?? 0),
              before: fmt.monthName(before),
              amountBefore: fmt.money(previous.at(-1) ?? 0),
            })}
            className="block touch-pan-y"
            onPointerMove={(e) => {
              const px = e.clientX - e.currentTarget.getBoundingClientRect().left - x0;
              setHover(Math.min(days - 1, Math.max(0, Math.round((px / (w || 1)) * (days - 1)))));
            }}
            onPointerLeave={() => setHover(null)}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line x1={x0} x2={x0 + w} y1={y(v)} y2={y(v)} stroke="var(--border)" />
                <text
                  x={x0 - 6}
                  y={y(v)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-fg-subtle text-[11px] tabular-nums"
                >
                  {fmt.whole(v)}
                </text>
              </g>
            ))}
            {[0, 9, 19, days - 1].map((i) => (
              <text
                key={i}
                x={x(i)}
                y={height - 5}
                textAnchor={i === 0 ? 'start' : i === days - 1 ? 'end' : 'middle'}
                className="fill-fg-subtle text-[11px] tabular-nums"
              >
                {i + 1}.
              </text>
            ))}
            {previous.some(Boolean) && (
              <path
                d={path(previous)}
                fill="none"
                stroke="var(--fg-subtle)"
                strokeWidth="2"
                strokeLinejoin="round"
                opacity="0.55"
              />
            )}
            {curve.length > 1 && (
              <path
                d={`${path(curve)}L${x(last)},${top + h}L${x(0)},${top + h}Z`}
                fill={GREEN}
                opacity="0.1"
              />
            )}
            <path
              d={path(curve)}
              fill="none"
              stroke={GREEN}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {line && (
              <>
                <line
                  x1={x0}
                  x2={x0 + w}
                  y1={y(line)}
                  y2={y(line)}
                  stroke="var(--fg-muted)"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
                <text
                  x={x0 + 4}
                  y={y(line) - 5}
                  className="fill-fg-muted text-[11px]"
                  paintOrder="stroke"
                  stroke="var(--bg)"
                  strokeWidth="3"
                >
                  {t('budgetLine', { amount: fmt.whole(line) })}
                </text>
              </>
            )}
            {hover !== null && (
              <line x1={x(hover)} x2={x(hover)} y1={top} y2={top + h} stroke="var(--fg-subtle)" />
            )}
            {last >= 0 && (hover === null || hover <= last) && (
              <circle
                cx={x(hover ?? last)}
                cy={y(curve[hover ?? last]!)}
                r="4.5"
                fill={GREEN}
                stroke="var(--bg)"
                strokeWidth="2"
              />
            )}
          </svg>
        )}
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-bg-elevated px-2.5 py-1.5 text-[12px] shadow-popover"
            style={{ left: Math.min(width - 85, Math.max(85, x(hover))) }}
          >
            <span className="text-fg-muted">{t('untilDay', { day: hover + 1 })}</span>
            {series.map(
              (s) =>
                s.value !== undefined && (
                  <span key={s.name} className="flex items-center gap-1.5">
                    <span className="h-0.5 w-3 rounded" style={{ background: s.color }} />
                    <span className="font-medium tabular-nums">{fmt.money(s.value)}</span>
                    <span className="text-fg-muted">{s.name}</span>
                  </span>
                ),
            )}
          </div>
        )}
      </div>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 text-[12px] text-fg-muted">
        {series.map((s, i) =>
          i && !previous.some(Boolean) ? null : (
            <span key={s.name} className="flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 rounded" style={{ background: s.color }} />
              {s.name}
            </span>
          ),
        )}
      </figcaption>
    </figure>
  );
}
