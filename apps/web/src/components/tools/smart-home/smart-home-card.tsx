'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { toolHref } from '@/lib/tools';
import { SmartTile, tileGrid } from './tile';
import { useSmartAct, useSmartHistory, useSmartHome } from './use-smart-home';

/** Karte der Startseite: Favoriten, ohne Favoriten die ersten Geräte */
export function SmartHomeCard({ ws }: { ws: string }) {
  const t = useTranslations('smartHome');
  const { data } = useSmartHome(true);
  const act = useSmartAct();
  const favorites = data?.entities.filter((e) => e.favorite) ?? [];
  const shown = favorites.length ? favorites : (data?.entities.slice(0, 6) ?? []);
  const history = useSmartHistory(shown.some((e) => e.domain === 'sensor')).data;
  if (!data) return null;
  if (!shown.length || data.problem)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 px-2 text-center text-[13px] text-fg-subtle">
        {data.problem
          ? t(`problems.${data.problem}`)
          : t(data.connected ? 'noDevices' : 'notConnected')}
        <Link href={toolHref(ws, 'smarthome')} className="text-accent hover:underline">
          {t('open')}
        </Link>
      </div>
    );
  return (
    <div className={`${tileGrid} p-1`} data-testid="smart-card">
      {shown.map((e) => (
        <SmartTile
          key={e.id}
          entity={e}
          history={history?.[e.id]}
          onAct={(input) => act.mutate({ entity: e, input })}
        />
      ))}
    </div>
  );
}
