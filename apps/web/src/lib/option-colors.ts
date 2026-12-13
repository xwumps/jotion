import type { OptionColor } from '@jotion/shared';

/** Optionsfarben (Notion-Farbtöne, gut lesbar in hell und dunkel). */
export const OPTION_HEX: Record<OptionColor, string> = {
  default: '#9b9a97',
  gray: '#787774',
  brown: '#9f6b53',
  orange: '#d9730d',
  yellow: '#cb912f',
  green: '#448361',
  blue: '#337ea9',
  purple: '#9065b0',
  pink: '#c14c8a',
  red: '#d44c47',
};

/** Eigene Farbe (#rrggbb) statt einer der Notion-Farben? */
export function isCustomColor(color: string | null | undefined): color is `#${string}` {
  return !!color && color.startsWith('#');
}

/** Kräftige Farbe einer Option (Punkte, Text, Diagramme). */
export function optionStrong(color: string | null | undefined): string {
  if (!color || color === 'default') return 'var(--fg-subtle)';
  return isCustomColor(color) ? color : `var(--c-${color})`;
}

/** Heller Hintergrund einer Option (Chips, Board-Spalten). */
export function optionSoft(color: string | null | undefined): string {
  if (!color || color === 'default') return 'var(--active)';
  return isCustomColor(color)
    ? `color-mix(in srgb, ${color} 22%, var(--bg))`
    : `var(--cb-${color})`;
}

/** Hex-Wert einer Option, z. B. für Diagramme. */
export function optionHex(color: string | null | undefined): string {
  if (isCustomColor(color)) return color;
  return OPTION_HEX[(color ?? 'default') as OptionColor] ?? OPTION_HEX.default;
}
