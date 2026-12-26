'use client';

import { ArrowRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { toolHref, TOOLS } from '@/lib/tools';
import { AppIcon } from '../tools/app-icon';
import { IconButton } from '../ui/icon-button';

/** Neue Apps seit der letzten Version; mit einer neuen Kennung erscheint der Hinweis wieder */
const NEWS = {
  id: '2026-12-apps',
  apps: [
    'calendar',
    'tasks',
    'boards',
    'grades',
    'insights',
    'library',
    'files',
    'smarthome',
    'assistant',
    'recipes',
    'money',
    'family',
  ],
};
const KEY = 'jotion:news';
const listeners = new Set<() => void>();
let seen: string | null | undefined;

function read(): string | null {
  if (seen === undefined)
    try {
      seen = window.localStorage.getItem(KEY);
    } catch {
      seen = null;
    }
  return seen;
}
function dismiss() {
  seen = NEWS.id;
  try {
    window.localStorage.setItem(KEY, NEWS.id);
  } catch {
    /* gilt dann bis zum Neuladen */
  }
  for (const l of listeners) l();
}

/** Einmaliger Hinweis auf neue Apps, bis man ihn schließt */
export function HomeNews({ ws }: { ws: string }) {
  const t = useTranslations('home.news');
  const tt = useTranslations('tools.items');
  const last = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    read,
    () => NEWS.id,
  );
  if (last === NEWS.id) return null;
  const apps = NEWS.apps.filter((id) => TOOLS.some((x) => x.id === id));
  return (
    <section
      className="relative mt-5 overflow-hidden rounded-2xl border border-border bg-bg-elevated p-4 sm:p-5"
      data-testid="home-news"
    >
      <IconButton
        className="absolute right-2.5 top-2.5 size-8"
        aria-label={t('close')}
        onClick={dismiss}
        data-testid="home-news-close"
      >
        <X />
      </IconButton>
      <h2 className="pr-9 text-[17px] font-semibold">{t('title', { count: apps.length })}</h2>
      <p className="mt-0.5 pr-9 text-[14px] text-fg-muted">{t('text')}</p>
      <ul className="-mx-1 mt-3 flex gap-1 overflow-x-auto pb-1">
        {apps.map((id) => (
          <li key={id}>
            <Link
              href={toolHref(ws, id)}
              className="flex w-[92px] flex-col items-center gap-1.5 rounded-xl px-1 py-2 text-center hover:bg-hover"
            >
              <AppIcon id={id} size={40} />
              <span className="w-full truncate text-[12px]">{tt(`${id}.name`)}</span>
            </Link>
          </li>
        ))}
        <li>
          <Link
            href={toolHref(ws)}
            className="flex h-full w-[92px] flex-col items-center justify-center gap-1 rounded-xl p-2 text-center text-[12px] text-fg-muted hover:bg-hover"
          >
            <ArrowRight className="size-5" />
            {t('all')}
          </Link>
        </li>
      </ul>
    </section>
  );
}
