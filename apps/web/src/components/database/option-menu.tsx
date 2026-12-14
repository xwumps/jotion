'use client';

import { OPTION_COLORS, type OptionColorValue } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Check, ChevronDown, MoreHorizontal, Pipette, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { isCustomColor } from '@/lib/option-colors';
import { ColorPicker } from '../ui/color-picker';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { optionStyle } from './property-meta';
import { autoFocusSearch } from '@/lib/touch';

export interface OptionLike {
  id: string;
  name: string;
  color: OptionColorValue;
}

/**
 * Menü einer Auswahl-Option wie in Notion: Name bearbeiten, löschen, Farbe wählen.
 * Sitzt als drei Punkte rechts in der Optionszeile.
 */
export function OptionMenu({
  option,
  onChange,
  onDelete,
  canDelete = true,
  className,
}: {
  option: OptionLike;
  onChange: (patch: Partial<OptionLike>) => void;
  onDelete: () => void;
  canDelete?: boolean;
  className?: string;
}) {
  const t = useTranslations('database');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(option.name);
  // Farbe lokal merken: Speichern schickt immer Name und Farbe zusammen, damit ein zweites
  // Speichern kurz danach (z. B. Enter nach Farbwahl) nicht mit altem Stand überschreibt
  const [color, setColor] = useState(option.color);
  const [custom, setCustom] = useState(false);
  const pick = (c: OptionColorValue) => {
    setColor(c);
    const n = name.trim();
    onChange({ color: c, ...(n && n !== option.name ? { name: n } : {}) });
  };
  const saveName = () => {
    const n = name.trim();
    if (n && n !== option.name) onChange({ name: n, color });
    else setName(option.name);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (!o) saveName();
        else {
          setName(option.name);
          setColor(option.color);
          setCustom(isCustomColor(option.color));
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('optionMenu.label', { name: option.name })}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-full text-fg-subtle hover:bg-active hover:text-fg data-[state=open]:bg-active',
            className,
          )}
          data-testid="option-menu"
        >
          <MoreHorizontal className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        className="max-h-[var(--radix-popover-content-available-height)] w-[240px] overflow-y-auto p-1.5"
        onClick={(e) => e.stopPropagation()}
        data-testid="option-menu-content"
      >
        <input
          autoFocus={autoFocusSearch()}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              saveName();
              setOpen(false);
            }
          }}
          aria-label={t('propertyMenu.optionName')}
          className="mb-1 h-8 w-full rounded-lg border border-border bg-bg px-2 text-[14px] outline-none focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_18%,transparent)]"
          data-testid="option-name"
        />
        {canDelete && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover"
            data-testid="option-delete"
          >
            <Trash2 className="size-4 text-fg-muted" />
            {t('optionMenu.delete')}
          </button>
        )}
        <div className="my-1 h-px bg-border" />
        <div className="px-2 pb-1 pt-1 text-[12px] font-medium text-fg-subtle">
          {t('optionMenu.colors')}
        </div>
        {OPTION_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => pick(c)}
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover"
            data-testid="option-color"
            data-color={c}
          >
            <span
              className="size-[18px] shrink-0 rounded-[5px] border border-[color-mix(in_srgb,var(--fg)_10%,transparent)]"
              style={optionStyle(c)}
            />
            {t(`colors.${c}`)}
            {color === c && <Check className="ml-auto size-4 text-fg-muted" />}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setCustom((v) => !v)}
          aria-expanded={custom}
          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-hover"
          data-testid="option-custom-color"
        >
          <span
            className="flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border border-[color-mix(in_srgb,var(--fg)_10%,transparent)]"
            style={
              isCustomColor(color)
                ? { background: color }
                : {
                    background:
                      'conic-gradient(#d44c47, #cb912f, #448361, #337ea9, #9065b0, #c14c8a, #d44c47)',
                  }
            }
          >
            {!isCustomColor(color) && <Pipette className="size-2.5 text-white" />}
          </span>
          {t('optionMenu.customColor')}
          {isCustomColor(color) && <Check className="ml-auto size-4 text-fg-muted" />}
          <ChevronDown
            className={cn(
              'size-4 text-fg-subtle transition-transform',
              !isCustomColor(color) && 'ml-auto',
              custom && 'rotate-180',
            )}
          />
        </button>
        {custom && (
          <ColorPicker
            value={isCustomColor(color) ? color : undefined}
            onChange={(hex) => pick(hex as OptionColorValue)}
            className="px-2 pb-1.5 pt-1"
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
