'use client';

import { cn } from '@jotion/ui';

/** Umschalter: wenige, sich ausschließende Möglichkeiten in einer Pille */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  testId,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  testId: string;
}) {
  return (
    <div className="flex rounded-lg bg-hover p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-7 flex-1 whitespace-nowrap rounded-md px-2.5 text-[13px] transition-colors touch:h-9',
            o.value === value
              ? 'bg-bg-elevated font-medium shadow-sm'
              : 'text-fg-muted hover:text-fg',
          )}
          data-testid={`${testId}-${o.value}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
