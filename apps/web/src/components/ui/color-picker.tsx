'use client';

import { cn } from '@jotion/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

type Hsv = { h: number; s: number; v: number };

const HEX_RE = /^#?([0-9a-f]{6})$/i;

export function hexToHsv(hex: string): Hsv {
  const m = HEX_RE.exec(hex.trim());
  const n = m ? parseInt(m[1]!, 16) : 0x337ea9;
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (k: number) => {
    const x = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
  };
  return `#${[f(5), f(3), f(1)]
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Eigener Farbwähler im Stil der übrigen Menüs: Fläche für Sättigung und Helligkeit,
 * Regler für den Farbton, Hex-Feld. Gespeichert wird beim Loslassen und bei Enter.
 */
export function ColorPicker({
  value,
  onChange,
  className,
}: {
  value: string | undefined;
  onChange: (hex: string) => void;
  className?: string;
}) {
  const t = useTranslations('colorPicker');
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value ?? '#337ea9'));
  const [text, setText] = useState(() => (value ?? hsvToHex(hsv)).toLowerCase());
  const hex = hsvToHex(hsv);
  const lastValue = useRef(value);
  useEffect(() => {
    if (value && value !== lastValue.current && HEX_RE.test(value)) {
      setHsv(hexToHsv(value));
      setText(value.toLowerCase());
    }
    lastValue.current = value;
  }, [value]);

  const commit = (next: string) => {
    lastValue.current = next;
    onChange(next);
  };

  /** Ziehen auf Fläche oder Regler: live anzeigen, beim Loslassen speichern */
  const drag =
    (apply: (x: number, y: number) => Hsv) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      let current = hsv;
      const at = (ev: { clientX: number; clientY: number }) => {
        const r = el.getBoundingClientRect();
        current = apply(
          clamp((ev.clientX - r.left) / r.width),
          clamp((ev.clientY - r.top) / r.height),
        );
        setHsv(current);
        setText(hsvToHex(current));
      };
      at(e);
      const move = (ev: PointerEvent) => at(ev);
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        commit(hsvToHex(current));
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    };

  const nudge = (patch: Partial<Hsv>) => {
    const next = { ...hsv, ...patch };
    setHsv(next);
    setText(hsvToHex(next));
    commit(hsvToHex(next));
  };

  const applyText = () => {
    const m = HEX_RE.exec(text.trim());
    if (!m) {
      setText(hex);
      return;
    }
    const next = `#${m[1]!.toLowerCase()}`;
    setHsv(hexToHsv(next));
    setText(next);
    if (next !== value) commit(next);
  };

  return (
    <div className={cn('flex flex-col gap-2', className)} data-testid="color-picker">
      <div
        role="slider"
        tabIndex={0}
        aria-label={t('area')}
        aria-valuetext={hex}
        aria-valuenow={Math.round(hsv.s * 100)}
        onPointerDown={drag((x, y) => ({ ...hsv, s: x, v: 1 - y }))}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.02;
          const map: Record<string, Partial<Hsv>> = {
            ArrowLeft: { s: clamp(hsv.s - step) },
            ArrowRight: { s: clamp(hsv.s + step) },
            ArrowUp: { v: clamp(hsv.v + step) },
            ArrowDown: { v: clamp(hsv.v - step) },
          };
          if (map[e.key]) {
            e.preventDefault();
            e.stopPropagation();
            nudge(map[e.key]!);
          }
        }}
        className="relative h-[132px] w-full cursor-crosshair touch-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent"
        style={{
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`,
        }}
        data-testid="color-area"
      >
        <span
          className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.3)]"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }}
        />
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={t('hue')}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        onPointerDown={drag((x) => ({ ...hsv, h: x * 360 }))}
        onKeyDown={(e) => {
          const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
          if (d) {
            e.preventDefault();
            e.stopPropagation();
            nudge({ h: (hsv.h + d * (e.shiftKey ? 30 : 5) + 360) % 360 });
          }
        }}
        className="relative h-3 w-full cursor-pointer touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
        style={{
          background:
            'linear-gradient(to right, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)',
        }}
        data-testid="color-hue"
      >
        <span
          className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.3)]"
          style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }}
        />
      </div>
      <div className="flex items-center gap-2">
        <span
          className="size-7 shrink-0 rounded-lg border border-[color-mix(in_srgb,var(--fg)_12%,transparent)]"
          style={{ background: hex }}
          aria-hidden
        />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={applyText}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              applyText();
            }
          }}
          spellCheck={false}
          aria-label={t('hex')}
          className="h-7 min-w-0 flex-1 rounded-lg border border-border bg-bg px-2 font-mono text-[13px] outline-none focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_18%,transparent)]"
          data-testid="color-hex"
        />
      </div>
    </div>
  );
}
