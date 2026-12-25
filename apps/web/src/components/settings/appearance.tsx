'use client';

import { cn } from '@jotion/ui';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import {
  ACCENTS,
  BANNERS,
  HOME_PARTS,
  LOOKS,
  setAppearance,
  useAppearance,
} from '@/lib/appearance';
import { ThemeSwitch } from '../theme-switch';
import { Switch } from '../ui/switch';

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="border-b border-border py-6 first:pt-0 last:border-0">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-[13px] text-fg-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const ring = (on: boolean) =>
  cn(
    'outline-offset-2 transition-shadow focus-visible:outline-2 focus-visible:outline-accent',
    on ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg' : 'hover:ring-2 hover:ring-border',
  );

/** Einstellungen, Darstellung: Farben und Aufbau der Startseite, gilt sofort und je Browser */
export function AppearanceSettings() {
  const t = useTranslations('appearance');
  const a = useAppearance();
  return (
    <div data-testid="appearance-settings">
      <Group title={t('mode')}>
        <div className="max-w-[240px]">
          <ThemeSwitch />
        </div>
      </Group>

      <Group title={t('look')} hint={t('lookHint')}>
        <div
          className="grid grid-cols-2 gap-4 sm:grid-cols-3"
          role="radiogroup"
          aria-label={t('look')}
        >
          {LOOKS.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={a.look === id}
              onClick={() => setAppearance({ look: id })}
              className="group text-left text-[13px] outline-none"
              data-testid={`look-${id}`}
            >
              {/* Kleine Vorschau in den Farben der Farbwelt */}
              <span
                data-look={id}
                className={cn(
                  'jt-look mb-2 flex h-20 overflow-hidden rounded-xl border border-border bg-bg',
                  ring(a.look === id),
                )}
              >
                <span className="flex w-1/3 flex-col gap-1.5 border-r border-border bg-bg-sidebar p-2">
                  <span className="h-1.5 w-4/5 rounded bg-fg-subtle/50" />
                  <span className="h-1.5 w-3/5 rounded bg-fg-subtle/50" />
                </span>
                <span className="flex flex-1 flex-col gap-1.5 p-2.5">
                  <span className="h-2 w-3/5 rounded bg-fg" />
                  <span className="h-1.5 w-full rounded bg-fg-subtle/60" />
                  <span className="h-1.5 w-4/5 rounded bg-fg-subtle/60" />
                  <span className="mt-auto h-3 w-8 rounded bg-accent" />
                </span>
              </span>
              <span className={cn(a.look === id && 'font-semibold')}>{t(`looks.${id}`)}</span>
            </button>
          ))}
        </div>
      </Group>

      <Group title={t('accent')} hint={t('accentHint')}>
        <div className="flex flex-wrap gap-3" role="radiogroup" aria-label={t('accent')}>
          {ACCENTS.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={a.accent === id}
              aria-label={t(`accents.${id}`)}
              title={t(`accents.${id}`)}
              data-accent={id}
              onClick={() => setAppearance({ accent: id })}
              className={cn(
                'jt-swatch flex size-9 items-center justify-center rounded-full text-white',
                ring(a.accent === id),
              )}
              data-testid={`accent-${id}`}
            >
              {a.accent === id && <Check className="size-4" strokeWidth={3} />}
            </button>
          ))}
        </div>
      </Group>

      <Group title={t('banner')} hint={t('bannerHint')}>
        <div
          className="grid grid-cols-2 gap-4 sm:grid-cols-4"
          role="radiogroup"
          aria-label={t('banner')}
        >
          {BANNERS.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={a.banner === id}
              onClick={() => setAppearance({ banner: id })}
              className="text-left text-[13px] outline-none"
              data-testid={`banner-${id}`}
            >
              <span
                data-banner={id === 'auto' ? 'sunset' : id}
                className={cn(
                  'mb-2 block h-14 rounded-xl',
                  id === 'none' ? 'border border-dashed border-border' : 'jt-banner',
                  ring(a.banner === id),
                )}
              />
              <span className={cn(a.banner === id && 'font-semibold')}>{t(`banners.${id}`)}</span>
            </button>
          ))}
        </div>
      </Group>

      <Group title={t('home')} hint={t('homeHint')}>
        <div className="flex max-w-[420px] flex-col gap-3 text-[14px]">
          {HOME_PARTS.map((id) => (
            <div key={id} className="flex items-center justify-between gap-4">
              <span>{t(`parts.${id}`)}</span>
              <Switch
                checked={!a.hidden.includes(id)}
                onCheckedChange={(on) =>
                  setAppearance({
                    hidden: on ? a.hidden.filter((x) => x !== id) : [...a.hidden, id],
                  })
                }
                aria-label={t(`parts.${id}`)}
                data-testid={`home-part-${id}`}
              />
            </div>
          ))}
        </div>
      </Group>
    </div>
  );
}
