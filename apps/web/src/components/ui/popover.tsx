'use client';

import * as P from '@radix-ui/react-popover';
import { cn } from '@jotion/ui';
import type { ComponentProps } from 'react';

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverAnchor = P.Anchor;
export const PopoverClose = P.Close;

export function PopoverContent({
  className,
  align = 'start',
  sideOffset = 6,
  collisionPadding = 8,
  ...props
}: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          // Nie größer als der freie Platz im Fenster: lieber innen scrollen als abschneiden
          'z-50 max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-16px)] overflow-y-auto overflow-x-hidden rounded-[10px] bg-bg-elevated text-fg shadow-popover outline-none',
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}
