import { cn } from '@jotion/ui';
import { LayoutGrid } from 'lucide-react';
import { TOOLS } from '@/lib/tools';

/** Farbige Kachel einer App; ohne passende App das neutrale Symbol der Übersicht */
export function AppIcon({
  id,
  size = 20,
  className,
}: {
  id: string;
  size?: number;
  className?: string;
}) {
  const app = TOOLS.find((t) => t.id === id);
  const Icon = app?.icon ?? LayoutGrid;
  return (
    <span
      aria-hidden
      className={cn('jt-app-icon', className)}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        ['--app' as string]: `var(--c-${app?.color ?? 'gray'})`,
      }}
    >
      <Icon style={{ width: size * 0.6, height: size * 0.6 }} strokeWidth={2.2} />
    </span>
  );
}
