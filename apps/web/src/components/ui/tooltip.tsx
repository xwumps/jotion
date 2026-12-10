'use client';

import * as T from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';

export const TooltipProvider = T.Provider;

export function Tooltip({
  label,
  children,
  side = 'bottom',
}: {
  label: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  return (
    <T.Root delayDuration={400}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className="z-50 rounded-md bg-[rgba(15,15,15,0.86)] px-2 py-1 text-[12px] font-medium text-white/90 shadow-[0_4px_12px_rgba(0,0,0,0.18)] backdrop-blur-md dark:bg-[rgba(70,70,70,0.86)]"
        >
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
