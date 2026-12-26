'use client';

import type { SmartHomeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useTranslations } from 'next-intl';
import { inputClass } from '../../ui/field';
import { Select } from '../../ui/select';
import { useSmartHomeSettings } from './use-smart-home';

/** Szene oder Skript zum Beginn und Ende einer Fokus-Phase wählen; ohne Szenen nichts */
export function FocusScenes({ home }: { home: SmartHomeDto | undefined }) {
  const t = useTranslations('smartHome.focus');
  const { setFocus } = useSmartHomeSettings();
  const scenes = home?.entities.filter((e) => e.domain === 'scene' || e.domain === 'script') ?? [];
  if (!home || !scenes.length) return null;
  return (
    <section className="mt-8 w-full rounded-2xl border border-border p-4" data-testid="smart-focus">
      <h2 className="text-[14px] font-semibold">{t('title')}</h2>
      <p className="mt-0.5 text-[13px] text-fg-muted">{t('hint')}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {(['start', 'end'] as const).map((event) => (
          <label key={event} className="text-[12px] font-medium text-fg-muted">
            {t(event)}
            <Select
              value={home.focus[event] ?? ''}
              onChange={(e) => setFocus.mutate({ ...home.focus, [event]: e.target.value || null })}
              className={cn(inputClass, 'mt-1 text-fg')}
              data-testid={`smart-focus-${event}`}
            >
              <option value="">{t('nothing')}</option>
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </label>
        ))}
      </div>
    </section>
  );
}
