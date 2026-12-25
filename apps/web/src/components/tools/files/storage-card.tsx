'use client';

import type { FileItemDto, FileSummaryDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useLocale, useTranslations } from 'next-intl';
import { formatBytes } from '@/lib/upload';
import { FileThumb } from './file-bits';
import { KIND_STYLE } from './use-files';

/** Belegter Platz nach Art (zugleich Filter) und die größten Dateien */
export function StorageCard({
  data,
  kind,
  onKind,
  onOpen,
}: {
  data: FileSummaryDto;
  kind: string | null;
  onKind: (kind: string | null) => void;
  onOpen: (file: FileItemDto) => void;
}) {
  const t = useTranslations('files');
  const locale = useLocale();
  return (
    <section
      className="jt-app-card mb-6 grid gap-6 p-4 hover:!transform-none sm:p-5 lg:grid-cols-[1fr_300px]"
      style={{ ['--app' as string]: 'var(--c-brown)' }}
      aria-label={t('storage')}
      data-testid="files-storage"
    >
      <div className="min-w-0">
        <h2 className="text-[13px] font-medium text-fg-muted">{t('storage')}</h2>
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5">
          <span className="text-[30px] font-semibold leading-tight tracking-tight">
            {formatBytes(data.size, locale)}
          </span>
          <span className="text-[13px] text-fg-muted">
            {t('total', { count: data.count })}
            {data.shelf.count > 0 &&
              `, ${t('inShelf', { size: formatBytes(data.shelf.size, locale) })}`}
          </span>
        </p>
        <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          {data.kinds.map((k) => (
            <span
              key={k.kind}
              className={cn(
                'min-w-1 transition-opacity duration-200',
                kind && kind !== k.kind && 'opacity-30',
              )}
              style={{ flexGrow: k.size, background: `var(--c-${KIND_STYLE[k.kind].color})` }}
            />
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {data.kinds.map((k) => (
            <li key={k.kind}>
              <button
                type="button"
                aria-pressed={kind === k.kind}
                onClick={() => onKind(kind === k.kind ? null : k.kind)}
                className={cn(
                  'flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] transition-colors touch:h-10',
                  kind === k.kind
                    ? 'border-fg/30 bg-active font-medium'
                    : 'border-border bg-bg-elevated hover:bg-hover',
                )}
                data-testid={`files-kind-${k.kind}`}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ background: `var(--c-${KIND_STYLE[k.kind].color})` }}
                  aria-hidden
                />
                {t(`kinds.${k.kind}`)}
                <span className="tabular-nums text-fg-subtle">
                  {k.count} · {formatBytes(k.size, locale)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 max-lg:hidden">
        <h2 className="mb-1.5 text-[13px] font-medium text-fg-muted">{t('largest')}</h2>
        <ul data-testid="files-largest">
          {data.largest.slice(0, 4).map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => onOpen(f)}
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-1.5 text-left text-[13px] hover:bg-hover"
              >
                <FileThumb file={f} iconSize={14} className="size-6 shrink-0 rounded" />
                <span className="min-w-0 flex-1 truncate">{f.name ?? t('unnamed')}</span>
                <span className="shrink-0 tabular-nums text-fg-subtle">
                  {formatBytes(f.size, locale)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
