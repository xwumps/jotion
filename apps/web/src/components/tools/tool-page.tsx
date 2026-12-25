'use client';

import { cn } from '@jotion/ui';
import { ChevronRight, Pin } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { toolHref, togglePinnedTool, usePinnedTools } from '@/lib/tools';
import { useDocumentTitle } from '@/lib/use-document-title';
import { MobileMenuButton } from '../app/mobile-bar';
import { IconButton } from '../ui/icon-button';
import { Tooltip } from '../ui/tooltip';
import { AppIcon } from './app-icon';

/** Rahmen für ein Werkzeug: Pfad zurück zur Übersicht, Name, Anheften, eigene Knöpfe rechts */
export function ToolPage({
  ws,
  id,
  actions,
  wide,
  sub,
  children,
}: {
  ws: string;
  id: string;
  actions?: ReactNode;
  /** Ganze Breite nutzen (z. B. Graph) */
  wide?: boolean;
  /** Unterseite der App: steht hinter dem Namen, der dann zurückführt */
  sub?: string;
  children: ReactNode;
}) {
  const t = useTranslations('tools');
  const name = t(`items.${id}.name`);
  useDocumentTitle(`${sub || name} | Jotion`);
  return (
    <div
      className={cn('mx-auto flex min-h-full w-full flex-col', !wide && 'max-w-[880px]')}
      data-testid={`tool-${id}`}
    >
      <header className="flex h-12 shrink-0 items-center gap-1 px-2 text-[14px] sm:px-6 md:pl-14">
        <MobileMenuButton />
        <Link
          href={toolHref(ws)}
          className="rounded-md px-1.5 py-1 text-fg-muted hover:bg-hover"
          data-testid="tool-back"
        >
          {t('title')}
        </Link>
        <ChevronRight className="size-3.5 text-fg-subtle" aria-hidden />
        <AppIcon id={id} size={22} className="ml-1" />
        {sub === undefined ? (
          <>
            <h1 className="truncate px-1.5 font-semibold">{name}</h1>
            <PinButton id={id} />
          </>
        ) : (
          <>
            <Link
              href={toolHref(ws, id)}
              className="shrink-0 rounded-md px-1.5 py-1 font-semibold hover:bg-hover"
              data-testid="tool-up"
            >
              {name}
            </Link>
            <ChevronRight
              className="hidden size-3.5 shrink-0 text-fg-subtle sm:block"
              aria-hidden
            />
            <span className="hidden min-w-0 truncate px-1.5 text-fg-muted sm:block">{sub}</span>
          </>
        )}
        <div className="ml-auto flex items-center gap-1.5">{actions}</div>
      </header>
      <div className={cn('flex min-h-0 flex-1 flex-col', !wide && 'px-4 pb-16 pt-4 sm:px-14')}>
        {children}
      </div>
    </div>
  );
}

export function PinButton({ id }: { id: string }) {
  const t = useTranslations('tools');
  const pinned = usePinnedTools().includes(id);
  const label = t(pinned ? 'unpin' : 'pin');
  return (
    <Tooltip label={label}>
      <IconButton
        className="size-7"
        aria-label={label}
        aria-pressed={pinned}
        onClick={() => togglePinnedTool(id)}
        data-testid={`tool-pin-${id}`}
      >
        <Pin className={cn(pinned && 'fill-current text-accent')} />
      </IconButton>
    </Tooltip>
  );
}
