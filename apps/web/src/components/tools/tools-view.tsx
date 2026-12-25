'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useToolStats } from '@/lib/tool-stats';
import { TOOL_GROUPS, toolHref, TOOLS } from '@/lib/tools';
import { useDocumentTitle } from '@/lib/use-document-title';
import { AppIcon } from './app-icon';
import { PinButton } from './tool-page';

/** Übersicht aller Apps, nach Themen sortiert, mit dem Stand von heute */
export function ToolsView({ ws }: { ws: string }) {
  const t = useTranslations('tools');
  const stats = useToolStats(ws);
  useDocumentTitle(`${t('title')} | Jotion`);
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-8 sm:px-12 sm:py-12" data-testid="tools">
      <h1 className="text-[32px] font-bold tracking-[-0.02em]">{t('title')}</h1>
      <p className="mt-1.5 text-[15px] text-fg-muted">{t('intro')}</p>
      {TOOL_GROUPS.map((group) => (
        <section key={group} className="mt-9">
          <h2 className="mb-3 text-[15px] font-semibold">{t(`groups.${group}`)}</h2>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {TOOLS.filter((x) => x.group === group).map(({ id, color }) => {
              const stat = stats[id];
              return (
                <div
                  key={id}
                  className="jt-app-card group relative"
                  style={{ ['--app' as string]: `var(--c-${color})` }}
                >
                  <Link
                    href={toolHref(ws, id)}
                    className="flex h-full min-h-[168px] flex-col rounded-2xl p-4.5 outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    data-testid={`tool-card-${id}`}
                  >
                    <AppIcon id={id} size={44} />
                    <span className="mt-3.5 text-[16px] font-semibold">
                      {t(`items.${id}.name`)}
                    </span>
                    <span className="mt-0.5 text-[13px] leading-snug text-fg-muted">
                      {t(`items.${id}.hint`)}
                    </span>
                    {stat && (
                      <span className="mt-auto pt-3">
                        {stat.progress !== undefined && (
                          <span className="mb-1.5 block h-1 overflow-hidden rounded-full bg-active">
                            <span
                              className="block h-full rounded-full bg-[var(--app)] transition-[width] duration-500"
                              style={{ width: `${stat.progress * 100}%` }}
                            />
                          </span>
                        )}
                        <span className="text-[13px] font-medium text-[var(--app)]">
                          {stat.text}
                        </span>
                      </span>
                    )}
                  </Link>
                  <div className="absolute right-3 top-3">
                    <PinButton id={id} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
