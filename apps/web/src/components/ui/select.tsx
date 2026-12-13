'use client';

import { cn } from '@jotion/ui';
import { Check, ChevronDown } from 'lucide-react';
import {
  Children,
  isValidElement,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Popover, PopoverAnchor, PopoverContent } from './popover';

type Item =
  | { kind: 'group'; label: string }
  | { kind: 'option'; value: string; label: string; disabled: boolean };

const textOf = (node: ReactNode): string =>
  Children.toArray(node)
    .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
    .join('');

/** <option> und <optgroup> aus den Kindern lesen (auch aus map() und Fragmenten). */
function readItems(children: ReactNode, out: Item[] = []): Item[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{
      value?: unknown;
      label?: string;
      disabled?: boolean;
      hidden?: boolean;
      children?: ReactNode;
    }>;
    if (el.type === 'option') {
      if (el.props.hidden) return;
      const label = textOf(el.props.children);
      out.push({
        kind: 'option',
        value: el.props.value !== undefined ? String(el.props.value) : label,
        label,
        disabled: Boolean(el.props.disabled),
      });
    } else if (el.type === 'optgroup') {
      out.push({ kind: 'group', label: el.props.label ?? '' });
      readItems(el.props.children, out);
    } else if (el.props.children) readItems(el.props.children, out);
  });
  return out;
}

/**
 * Auswahlfeld mit eigener Liste wie in Notion statt des Browser-Menüs.
 * Darunter liegt unsichtbar ein echtes <select>: Formulare, Tastatur (Pfeile), Screenreader und
 * Tests bleiben wie gewohnt; ein Klick oder Enter öffnet die eigene Liste. Auf Touch-Geräten
 * öffnet sich weiterhin die Auswahl des Systems.
 */
export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  onKeyDown,
  onMouseDown,
  onPointerDown,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const ref = useRef<HTMLSelectElement>(null);
  const pointer = useRef<string>('mouse');
  const [open, setOpen] = useState(false);
  const [inner, setInner] = useState(defaultValue !== undefined ? String(defaultValue) : undefined);
  const items = readItems(children);
  const options = items.filter((i) => i.kind === 'option');
  const current =
    value !== undefined && value !== null
      ? String(value)
      : (inner ?? ref.current?.value ?? options[0]?.value ?? '');
  const selected = options.find((o) => o.value === current);

  const choose = (v: string) => {
    setOpen(false);
    const el = ref.current;
    if (!el || v === el.value) return;
    // Wert wie bei einer echten Auswahl setzen, damit onChange das gewohnte Ereignis bekommt
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div
          className={cn(
            'relative inline-flex min-w-0 items-center gap-1 text-left focus-within:ring-2 focus-within:ring-accent/40',
            disabled && 'pointer-events-none opacity-60',
            className,
          )}
          data-state={open ? 'open' : 'closed'}
        >
          <span className="min-w-0 flex-1 truncate">{selected?.label ?? ''}</span>
          <ChevronDown className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
          <select
            ref={ref}
            value={value}
            defaultValue={defaultValue}
            disabled={disabled}
            onChange={(e) => {
              setInner(e.target.value);
              onChange?.(e);
            }}
            onPointerDown={(e) => {
              pointer.current = e.pointerType;
              onPointerDown?.(e);
            }}
            onMouseDown={(e) => {
              onMouseDown?.(e);
              if (pointer.current === 'touch' || e.defaultPrevented) return;
              e.preventDefault();
              e.currentTarget.focus();
              setOpen((o) => !o);
            }}
            onKeyDown={(e) => {
              onKeyDown?.(e);
              if (e.defaultPrevented) return;
              if (e.key === ' ' || e.key === 'Enter' || (e.altKey && e.key === 'ArrowDown')) {
                e.preventDefault();
                setOpen(true);
              }
            }}
            className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
            {...rest}
          >
            {children}
          </select>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="min-w-[var(--radix-popover-trigger-width)] max-w-[320px] p-1"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          ref.current?.focus();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          const list = [
            ...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=option]:not(:disabled)'),
          ];
          const i = list.indexOf(document.activeElement as HTMLButtonElement);
          const next =
            e.key === 'ArrowDown' ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1);
          list[next]?.focus();
        }}
        role="listbox"
        data-testid="select-list"
      >
        {items.map((it, i) =>
          it.kind === 'group' ? (
            <div
              key={`g${i}`}
              className="px-2 pb-1 pt-2 text-[12px] font-medium text-fg-subtle first:pt-1"
            >
              {it.label}
            </div>
          ) : (
            <button
              key={`o${i}`}
              type="button"
              role="option"
              aria-selected={it.value === current}
              disabled={it.disabled}
              autoFocus={it.value === current}
              onClick={() => choose(it.value)}
              className={cn(
                'flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[14px] outline-none hover:bg-hover focus-visible:bg-hover disabled:opacity-40',
                it.value === current && 'font-medium',
              )}
            >
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.value === current && <Check className="size-4 shrink-0 text-fg-muted" />}
            </button>
          ),
        )}
      </PopoverContent>
    </Popover>
  );
}
