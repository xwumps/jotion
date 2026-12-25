'use client';

import { ArrowRight, House } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { toolHref } from '@/lib/tools';
import { SmartHomeCard } from '../tools/smart-home/smart-home-card';
import { useSmartHome } from '../tools/smart-home/use-smart-home';

/** Favoriten aus dem Zuhause, sobald Home Assistant verbunden ist und Geräte gewählt sind */
export function HomeSmart({ ws }: { ws: string }) {
  const t = useTranslations('tools.items.smarthome');
  const home = useSmartHome().data;
  if (!home?.entities.length) return null;
  return (
    <section className="mt-10" aria-labelledby="smart-title" data-testid="home-smart">
      <h2 id="smart-title" className="mb-3 text-[13px] font-medium text-fg-muted">
        <Link
          href={toolHref(ws, 'smarthome')}
          className="group/s inline-flex items-center gap-1.5 hover:text-fg"
        >
          <House className="size-3.5" />
          {t('name')}
          <ArrowRight className="size-3.5 opacity-0 transition-opacity group-hover/s:opacity-100" />
        </Link>
      </h2>
      <div className="-mx-1">
        <SmartHomeCard ws={ws} />
      </div>
    </section>
  );
}
