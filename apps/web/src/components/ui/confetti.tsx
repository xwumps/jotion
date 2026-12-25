'use client';

import { useMemo } from 'react';

const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'];

/** Kurzer Konfettiregen für Erfolge; entfällt, wenn das Gerät weniger Bewegung wünscht */
export function Confetti({ count = 70 }: { count?: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: `${Math.random() * 100}%`,
        background: `var(--c-${COLORS[i % COLORS.length]})`,
        animationDelay: `${Math.random() * 0.5}s`,
        animationDuration: `${1.8 + Math.random() * 1.6}s`,
        ['--drift' as string]: `${Math.random() * 160 - 80}px`,
        ['--turn' as string]: `${360 + Math.random() * 720}deg`,
      })),
    [count],
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden>
      {bits.map((style, i) => (
        <span key={i} className="jt-confetti" style={style} />
      ))}
    </div>
  );
}
