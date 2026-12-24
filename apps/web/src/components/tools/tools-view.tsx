'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { TOOL_GROUPS, toolHref, TOOLS } from '@/lib/tools';
import { useDocumentTitle } from '@/lib/use-document-title';
import { PinButton } from './tool-page';

/** Übersicht aller Werkzeuge, nach Themen sortiert */
export function ToolsView({ ws }: { ws: string }) {
  const t = useTranslations('tools');
  useDocumentTitle(`${t('title')} | Jotion`);
  return (
    <div className="mx-auto w-full max-w-[880px] px-4 py-8 sm:px-14 sm:py-14" data-testid="tools">
      <h1 className="text-[28px] font-bold tracking-tight">{t('title')}</h1>
      <p className="mt-1.5 text-[14px] text-fg-muted">{t('intro')}</p>
      {TOOL_GROUPS.map((group) => {
        const items = TOOLS.filter((x) => x.group === group);
        if (!items.length) return null;
        return (
          <section key={group} className="mt-8">
            <h2 className="mb-2.5 text-[13px] font-medium text-fg-subtle">
              {t(`groups.${group}`)}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map(({ id, icon: Icon }) => (
                <div
                  key={id}
                  className="group relative rounded-xl border border-border bg-bg transition-colors hover:bg-hover"
                >
                  <Link
                    href={toolHref(ws, id)}
                    className="flex h-full gap-3.5 rounded-xl p-4 pr-11 outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    data-testid={`tool-card-${id}`}
                  >
                    <Icon className="mt-0.5 size-5 shrink-0 text-fg-muted" aria-hidden />
                    <span>
                      <span className="block text-[14px] font-medium">{t(`items.${id}.name`)}</span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-fg-muted">
                        {t(`items.${id}.hint`)}
                      </span>
                    </span>
                  </Link>
                  <div className="absolute right-2.5 top-2.5">
                    <PinButton id={id} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
