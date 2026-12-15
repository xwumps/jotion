'use client';

import { cn } from '@jotion/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Blatt, das von unten hochfährt (Handy), mit Griff oben. Nach unten wischen, Tippen daneben
 * oder Escape schließt es.
 */
export function Sheet({
  open,
  onClose,
  label,
  children,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  testId?: string;
}) {
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setDy(0);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const onDown = (e: React.PointerEvent) => {
    start.current = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (start.current === null) return;
    setDy(Math.max(0, e.clientY - start.current));
  };
  const onUp = () => {
    if (start.current === null) return;
    start.current = null;
    if (dy > 80) onClose();
    else setDy(0);
  };

  return createPortal(
    <div className="fixed inset-0 z-50" data-testid={testId}>
      <div
        className="jt-overlay absolute inset-0"
        data-state="open"
        onClick={onClose}
        aria-hidden
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={cn(
          'jt-sheet absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-2xl bg-bg-sidebar pb-[env(safe-area-inset-bottom)] shadow-popover outline-none',
          start.current === null && 'transition-transform duration-200',
        )}
        style={{ transform: `translateY(${dy}px)` }}
      >
        <div
          className="flex h-6 shrink-0 touch-none items-center justify-center"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          data-testid="sheet-handle"
        >
          <span className="h-1 w-9 rounded-full bg-fg-subtle/40" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-1">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Gruppe von Einträgen als weiße Karte (wie im Notion-Aktionsblatt). */
export function SheetGroup({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3 overflow-hidden rounded-xl bg-bg [&>*+*]:border-t [&>*+*]:border-border">
      {children}
    </div>
  );
}

export function SheetItem({
  icon: Icon,
  children,
  onClick,
  destructive,
  right,
  testId,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  children: ReactNode;
  onClick?: () => void;
  destructive?: boolean;
  right?: ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-12 w-full items-center gap-3 px-4 text-left text-[16px] active:bg-pressed',
        destructive && 'text-[var(--c-red)]',
      )}
      data-testid={testId}
    >
      {Icon && <Icon className="size-5 shrink-0 opacity-80" />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {right}
    </button>
  );
}
