import type { ContactDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { contactColor, initials } from '@/lib/contacts';
import { PageIcon } from '../../page/page-icon';

/** Runde Kachel mit Emoji, Bild oder den Anfangsbuchstaben in der Farbe des Kontakts */
export function ContactAvatar({
  contact: c,
  size = 36,
  className,
}: {
  contact: Pick<ContactDto, 'name' | 'color' | 'icon'>;
  size?: number;
  className?: string;
}) {
  const color = contactColor(c);
  const image = c.icon?.type === 'file';
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold leading-none text-white',
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: c.icon
          ? `color-mix(in srgb, var(--c-${color}) 22%, var(--bg-elevated))`
          : `linear-gradient(145deg, color-mix(in srgb, var(--c-${color}) 72%, white), var(--c-${color}))`,
      }}
    >
      {c.icon ? <PageIcon icon={c.icon} size={image ? size : size * 0.56} /> : initials(c.name)}
    </span>
  );
}
