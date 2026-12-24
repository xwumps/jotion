import type { ReactNode } from 'react';

/** Text mit gelb hinterlegten Stellen [Start, Ende), z. B. Suchtreffer */
export function Highlighted({ text, ranges }: { text: string; ranges: [number, number][] }) {
  const parts: ReactNode[] = [];
  let last = 0;
  ranges.forEach(([s, e], i) => {
    if (s > last) parts.push(text.slice(last, s));
    parts.push(
      <mark key={i} className="rounded-sm bg-[var(--cb-yellow)] px-px text-fg">
        {text.slice(s, e)}
      </mark>,
    );
    last = e;
  });
  parts.push(text.slice(last));
  return <>{parts}</>;
}
