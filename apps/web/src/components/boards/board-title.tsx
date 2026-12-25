'use client';

import type { PageDto } from '@jotion/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { usePageActions } from '@/lib/hooks';
import { IconPicker } from '../page/icon-picker';
import { PageIcon } from '../page/page-icon';

/** Symbol und Name des Boards, direkt auf der Fläche änderbar */
export function BoardTitle({ page, editable }: { page: PageDto; editable: boolean }) {
  const t = useTranslations('boards');
  const tp = useTranslations('page');
  const actions = usePageActions(page.workspaceId);
  const [title, setTitle] = useState(page.title);
  useEffect(() => setTitle(page.title), [page.title]);
  const save = () => {
    if (title !== page.title) actions.update.mutate({ id: page.id, title });
  };
  return (
    <div className="flex min-w-0 items-center gap-0.5">
      <IconPicker
        workspaceId={page.workspaceId}
        hasIcon={!!page.icon}
        onSelect={(icon) => editable && actions.update.mutate({ id: page.id, icon })}
      >
        <button
          type="button"
          disabled={!editable}
          aria-label={tp('changeIcon')}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-hover disabled:hover:bg-transparent"
        >
          <PageIcon icon={page.icon} size={20} />
        </button>
      </IconPicker>
      {/* Der unsichtbare Text gibt dem Feld seine Breite */}
      <span className="relative inline-grid min-w-0 max-w-[34vw] items-center sm:max-w-[280px]">
        <span
          aria-hidden
          className="invisible h-8 truncate whitespace-pre px-1.5 text-[14px] font-semibold"
        >
          {title || t('untitled')}
        </span>
        <input
          value={title}
          readOnly={!editable}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }}
          placeholder={t('untitled')}
          aria-label={t('titleLabel')}
          className="absolute inset-0 w-full truncate rounded-lg bg-transparent px-1.5 text-[14px] font-semibold outline-none placeholder:text-fg-subtle hover:bg-hover focus:bg-hover"
          data-testid="board-title"
        />
      </span>
    </div>
  );
}
