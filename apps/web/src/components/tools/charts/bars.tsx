import { cn } from '@jotion/ui';

export interface Bar {
  key: string | number;
  /** Beschriftung unter dem Balken; leer lassen, wo es zu eng wird */
  label: string;
  value: number;
  title: string;
}

/** Senkrechte Balken in einer Farbe; der Wert steht darüber (`values`) oder nur im Hinweis */
export function Bars({
  bars,
  color,
  height = 96,
  values,
  highlight,
  label,
}: {
  bars: Bar[];
  color: string;
  height?: number;
  values?: boolean;
  /** Kräftig gezeichnete Balken, die übrigen treten zurück */
  highlight?: (bar: Bar) => boolean;
  label: string;
}) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div role="group" aria-label={label}>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {bars.map((b) => (
          <div
            key={b.key}
            className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            title={b.title}
            role="img"
            aria-label={b.title}
          >
            {values && b.value > 0 && (
              <span className="mb-1 text-[12px] tabular-nums text-fg-muted">{b.value}</span>
            )}
            <div
              className={cn(
                'w-full max-w-9 rounded-t transition-[height,opacity] duration-300 group-hover:opacity-100',
                highlight && !highlight(b) && 'opacity-40',
              )}
              style={{
                background: b.value ? color : 'var(--hover)',
                // Platz für die Zahl über dem höchsten Balken lassen
                height: b.value ? `max(4px, ${(b.value / max) * (values ? 78 : 100)}%)` : 3,
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[3px]" aria-hidden>
        {bars.map((b) => (
          <span
            key={b.key}
            className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[11px] tabular-nums text-fg-subtle"
          >
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}
