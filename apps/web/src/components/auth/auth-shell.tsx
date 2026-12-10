import { JotionLogo } from '@jotion/ui';
import type { ReactNode } from 'react';

export function AuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="jt-auth-bg flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <div className="mb-7 flex justify-center">
        <JotionLogo className="[&_svg]:size-8 [&>span]:text-[22px]" />
      </div>
      <div className="w-full max-w-[380px] rounded-2xl border border-transparent bg-bg-elevated px-7 pb-7 pt-6 shadow-popover">
        <h1 className="text-center text-[20px] font-semibold tracking-[-0.015em]">{title}</h1>
        {intro && <p className="mt-2 text-center text-[14px] text-fg-muted">{intro}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

export const submitClass =
  'h-9 w-full rounded-lg bg-accent text-[14px] font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60';
