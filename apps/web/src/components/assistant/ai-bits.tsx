import type { ReactNode } from 'react';

/** Wartet auf Text */
export const AiDots = () => (
  <span className="jt-ai-dots" aria-hidden>
    <span />
    <span />
    <span />
  </span>
);

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-lg bg-[var(--cb-red)] px-3 py-2 text-[14px] text-[var(--c-red)]"
      data-testid="ai-error"
    >
      {children}
    </p>
  );
}
