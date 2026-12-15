import { cn } from '@jotion/ui';
import { forwardRef, type ButtonHTMLAttributes } from 'react';

/** Kleiner, quadratischer Knopf für Hover-Aktionen (Sidebar, Topbar). Auf Touch-Geräten größer (1.2). */
export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function IconButton({ className, type = 'button', ...props }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'jt-hit inline-flex size-6 shrink-0 touch:size-8 items-center justify-center rounded-full text-fg-muted transition-colors duration-100 hover:bg-hover hover:text-fg active:bg-pressed active:duration-0 [&_svg]:size-4',
          className,
        )}
        {...props}
      />
    );
  },
);
