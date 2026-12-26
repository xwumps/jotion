'use client';

import { cn } from '@jotion/ui';
import {
  AudioLines,
  CloudRain,
  Flame,
  MoonStar,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ambient, MIXES, useAmbient } from '@/lib/ambient';
import { SOUNDS, type Sound } from '@/lib/soundscape';
import { Switch } from '../ui/switch';

const ICONS: Record<Sound, LucideIcon> = {
  rain: CloudRain,
  waves: Waves,
  wind: Wind,
  fire: Flame,
  night: MoonStar,
  noise: AudioLines,
};
const MIX_IDS = Object.keys(MIXES) as (keyof typeof MIXES)[];

/** Klänge mischen: je Klang ein Regler, dazu fertige Mischungen */
export function FocusSounds({ className }: { className?: string }) {
  const t = useTranslations('focus');
  const { mix, playing, follow } = useAmbient();
  const same = (id: keyof typeof MIXES) => {
    const want: Partial<Record<Sound, number>> = MIXES[id];
    return SOUNDS.every((s) => (mix[s] ?? 0) === (want[s] ?? 0));
  };
  return (
    <section className={className} data-testid="focus-sounds" data-playing={playing}>
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-medium text-fg-muted">{t('sounds')}</h2>
        <SoundButton className="size-8 text-fg-muted hover:bg-hover" />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t('mixes')}>
        {MIX_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={playing && same(id)}
            onClick={() => ambient.setMix(MIXES[id])}
            className={cn(
              'rounded-full border px-3 py-1 text-[13px]',
              playing && same(id)
                ? 'border-accent text-accent'
                : 'border-border text-fg-muted hover:bg-hover',
            )}
            data-testid={`focus-mix-${id}`}
          >
            {t(`mix.${id}`)}
          </button>
        ))}
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {SOUNDS.map((s) => {
          const Icon = ICONS[s];
          const level = Math.round((mix[s] ?? 0) * 100);
          return (
            <li key={s} className="flex h-9 items-center gap-2.5 text-[13px]">
              <Icon
                className={cn(
                  'size-4 shrink-0',
                  playing && level ? 'text-accent' : 'text-fg-subtle',
                )}
              />
              <span className="w-[88px] shrink-0 truncate">{t(`names.${s}`)}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={level}
                onChange={(e) => ambient.setLevel(s, Number(e.target.value) / 100)}
                aria-label={t('volume', { name: t(`names.${s}`) })}
                className="h-4 min-w-0 flex-1 accent-accent"
                data-testid={`focus-sound-${s}`}
              />
            </li>
          );
        })}
      </ul>
      <label className="mt-2 flex items-center justify-between gap-3 text-[13px] text-fg-muted">
        {t('follow')}
        <Switch
          checked={follow}
          onCheckedChange={ambient.setFollow}
          data-testid="focus-sounds-follow"
        />
      </label>
    </section>
  );
}

/** Klänge an und aus */
export function SoundButton({ className }: { className?: string }) {
  const t = useTranslations('focus');
  const { playing } = useAmbient();
  return (
    <button
      type="button"
      onClick={ambient.toggle}
      aria-pressed={playing}
      aria-label={t(playing ? 'soundsOff' : 'soundsOn')}
      className={cn('flex shrink-0 items-center justify-center rounded-full', className)}
      data-testid="focus-sounds-toggle"
    >
      {playing ? <Volume2 className="size-[18px]" /> : <VolumeX className="size-[18px]" />}
    </button>
  );
}
