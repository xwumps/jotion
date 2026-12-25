'use client';

import * as M from '@radix-ui/react-dropdown-menu';
import { cn } from '@jotion/ui';
import { ChevronRight } from 'lucide-react';
import type { ComponentProps, ComponentType, ReactNode } from 'react';

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({
  className,
  align = 'start',
  sideOffset = 4,
  collisionPadding = 8,
  ...props
}: ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-[calc(100vw-16px)] min-w-[220px] overflow-y-auto overflow-x-hidden rounded-xl bg-bg-elevated p-1 text-fg shadow-popover outline-none',
          className,
        )}
        {...props}
      />
    </M.Portal>
  );
}

interface MenuItemProps extends ComponentProps<typeof M.Item> {
  icon?: ComponentType<{ className?: string }>;
  destructive?: boolean;
  shortcut?: string;
  children: ReactNode;
}

export function MenuItem({
  icon: Icon,
  destructive,
  shortcut,
  className,
  children,
  ...props
}: MenuItemProps) {
  return (
    <M.Item
      className={cn(
        'flex h-7 cursor-pointer select-none items-center gap-2 rounded-md px-2 text-[14px] touch:h-10 outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-hover',
        destructive && 'text-[var(--c-red)]',
        className,
      )}
      {...props}
    >
      {Icon && <Icon className="size-4 shrink-0 opacity-80" />}
      <span className="flex-1 truncate">{children}</span>
      {/* Tastenkürzel helfen auf Touch nicht */}
      {shortcut && <span className="text-[12px] text-fg-subtle touch:hidden">{shortcut}</span>}
    </M.Item>
  );
}

export function MenuCheckboxItem({
  checked,
  onCheckedChange,
  children,
  icon: Icon,
  'data-testid': testId,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  children: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  'data-testid'?: string;
}) {
  return (
    <M.Item
      data-testid={testId}
      onSelect={(e) => {
        e.preventDefault();
        onCheckedChange(!checked);
      }}
      className="flex h-7 cursor-pointer select-none items-center gap-2 rounded-md px-2 text-[14px] touch:h-10 outline-none data-[highlighted]:bg-hover"
    >
      {Icon && <Icon className="size-4 shrink-0 opacity-80" />}
      <span className="flex-1">{children}</span>
      <span
        role="switch"
        aria-checked={checked}
        className={cn(
          'relative h-[14px] w-[26px] shrink-0 rounded-full transition-colors duration-200',
          checked ? 'bg-accent' : 'bg-[rgba(135,131,120,0.3)]',
        )}
      >
        <span
          className={cn(
            'absolute top-[2px] size-[10px] rounded-full bg-white shadow-[0_1px_2px_rgba(15,15,15,0.2)] transition-[left] duration-200',
            checked ? 'left-[14px]' : 'left-[2px]',
          )}
        />
      </span>
    </M.Item>
  );
}

export function MenuSeparator() {
  return <M.Separator className="my-1 h-px bg-border" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <M.Label className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-[0.02em] text-fg-subtle">
      {children}
    </M.Label>
  );
}

export const MenuSub = M.Sub;

export function MenuSubTrigger({
  icon: Icon,
  className,
  children,
  ...props
}: ComponentProps<typeof M.SubTrigger> & {
  icon?: ComponentType<{ className?: string }>;
  children: ReactNode;
}) {
  return (
    <M.SubTrigger
      className={cn(
        'flex h-7 cursor-pointer select-none items-center gap-2 rounded-md px-2 text-[14px] touch:h-10 outline-none data-[highlighted]:bg-hover data-[state=open]:bg-hover',
        className,
      )}
      {...props}
    >
      {Icon && <Icon className="size-4 shrink-0 opacity-80" />}
      <span className="flex-1 truncate">{children}</span>
      <ChevronRight className="size-3.5 text-fg-subtle" />
    </M.SubTrigger>
  );
}

export function MenuSubContent({ className, ...props }: ComponentProps<typeof M.SubContent>) {
  return (
    <M.Portal>
      <M.SubContent
        sideOffset={6}
        collisionPadding={8}
        className={cn(
          'z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-[calc(100vw-16px)] min-w-[220px] overflow-y-auto overflow-x-hidden rounded-xl bg-bg-elevated p-1 text-fg shadow-popover outline-none',
          className,
        )}
        {...props}
      />
    </M.Portal>
  );
}
