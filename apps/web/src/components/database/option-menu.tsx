'use client';

import { OPTION_COLORS, type OptionColor } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Check, MoreHorizontal, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { optionStyle } from './property-meta';

export interface OptionLike {
  id: string;
  name: string;
  color: OptionColor;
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
        className="w-[240px] p-1.5"
        onClick={(e) => e.stopPropagation()}
        data-testid="option-menu-content"
      >
        <input
          autoFocus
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
            onClick={() => {
              setColor(c);
              const n = name.trim();
              onChange({ color: c, ...(n && n !== option.name ? { name: n } : {}) });
            }}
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
      </PopoverContent>
    </Popover>
  );
}
