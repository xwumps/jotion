'use client';

import * as P from '@radix-ui/react-popover';
import { cn } from '@jotion/ui';
import type { ComponentProps } from 'react';
import { isTouchDevice } from '@/lib/touch';

/**
 * Popups sind modal: Ein Klick außerhalb schließt nur das Popup und landet nicht im Element
 * darunter (wie die Ausklappmenüs). Wichtig vor allem auf dem Handy.
 */
export function Popover({ modal = true, ...props }: ComponentProps<typeof P.Root>) {
  return <P.Root modal={modal} {...props} />;
}
export const PopoverTrigger = P.Trigger;
export const PopoverAnchor = P.Anchor;
export const PopoverClose = P.Close;

export function PopoverContent({
  className,
  align = 'start',
  sideOffset = 6,
  collisionPadding = 8,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        onOpenAutoFocus={(e) => {
          onOpenAutoFocus?.(e);
          if (e.defaultPrevented || !isTouchDevice()) return;
          // Touch: nicht das erste Feld fokussieren (sonst öffnet sich die Tastatur)
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(e) => {
          onCloseAutoFocus?.(e);
          // 1.3.9: Touch: den Auslöser nach dem Schließen nicht fokussieren (sonst bleibt ein
          // blauer Rahmen daran stehen)
          if (!e.defaultPrevented && isTouchDevice()) e.preventDefault();
        }}
        className={cn(
          // Nie größer als der freie Platz im Fenster: lieber innen scrollen als abschneiden
          'z-50 max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-16px)] overflow-y-auto overflow-x-hidden rounded-xl bg-bg-elevated text-fg shadow-popover outline-none',
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}
