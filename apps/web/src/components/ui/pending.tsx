'use client';

import { cn } from '@jotion/ui';
import { Loader2 } from 'lucide-react';
import { useEffect, useState, type ComponentType } from 'react';

/** true erst, wenn `busy` länger als `delay` ms anhält. So flackert bei schnellen Antworten nichts. */
export function useDelayed(busy: boolean, delay = 300): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setShow(false);
      return;
    }
    const id = window.setTimeout(() => setShow(true), delay);
    return () => window.clearTimeout(id);
  }, [busy, delay]);
  return show;
}

/** Kleiner Kreisel (12 px) für Knöpfe, die auf den Server warten. */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-hidden className={cn('size-3 animate-spin', className)} />;
}

/**
 * Symbol eines Knopfs, das während einer Anfrage zum Kreisel wird.
 * `busy` sofort auf aria-busy setzen, das Symbol wechselt erst nach 300 ms.
 */
export function PendingIcon({
  busy,
  icon: Icon,
  className,
}: {
  busy: boolean;
  icon: ComponentType<{ className?: string }>;
  className?: string;
}) {
  const show = useDelayed(busy);
  return show ? <Spinner className={cn('size-4', className)} /> : <Icon className={className} />;
}

/** Kurz einen Haken zeigen (z. B. nach "Link kopieren"). Gibt [aktiv, auslösen] zurück. */
export function useFlash(ms = 1200): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const id = window.setTimeout(() => setOn(false), ms);
    return () => window.clearTimeout(id);
  }, [on, ms]);
  return [on, () => setOn(true)];
}
