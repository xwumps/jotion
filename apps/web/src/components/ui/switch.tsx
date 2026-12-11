'use client';

import { cn } from '@jotion/ui';
import type { InputHTMLAttributes } from 'react';

/**
 * Schalter wie in Notion: kleine Pille, blau wenn an.
 * Ein echtes Kontrollkästchen mit role="switch", damit Tastatur, Formulare
 * und Screenreader ohne Extra-Code funktionieren.
 */
export function Switch({
  checked,
  onCheckedChange,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> & {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      role="switch"
      checked={checked}
      aria-checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
      className={cn('jt-switch', className)}
      {...props}
    />
  );
}
