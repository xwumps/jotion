'use client';

import { atLeastLevel, type PageDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { FileText, ImageIcon, SmilePlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { usePage, usePageActions } from '@/lib/hooks';
import { PageEditor, type PageEditorHandle } from '../editor/page-editor';
import { SaveStatusProvider } from '../editor/save-status';
import { clearLocalCopy } from '../editor/collab-client';
import { CommentsPanel, CommentsProvider, useCommentsUi } from '../comments/comments-panel';
import { randomCover } from './cover-picker';
import { PageCoverView } from './page-cover';
import { IconPicker } from './icon-picker';
import { PageIcon } from './page-icon';
import { PageTopbar } from './page-topbar';
import { TitleEditor } from './title-editor';
import { BoardView } from '../boards/board-view';
import { DatabaseView } from '../database/database-view';
import { RowEmptyHint, RowProperties } from '../database/row-properties';
import { SchoolOverview } from '../school/school-overview';
import { SchoolRowPanel } from '../school/school-row-panel';
import { DayNav } from './day-nav';
import { Backlinks } from './backlinks';
import { MobileMenuButton } from '../app/mobile-bar';
import { useDocumentTitle } from '@/lib/use-document-title';

export function PageView({ pageId }: { pageId: string }) {
  const t = useTranslations('page');
  const query = usePage(pageId);

  useDocumentTitle(query.data ? `${query.data.title || t('untitledTitle')} | Jotion` : null);

  if (query.isError) {
    return (
      <div
        className="relative flex h-full flex-col items-center justify-center gap-2 text-center"
        data-testid="page-not-found"
      >
        <MobileMenuButton className="absolute left-2 top-1.5" />
        <FileText className="size-10 text-fg-subtle" />
        <h1 className="text-[18px] font-semibold">{t('notFound')}</h1>
        <p className="max-w-sm text-[14px] text-fg-muted">{t('notFoundHint')}</p>
      </div>
    );
  }
  if (!query.data)
    return (
      <div className="h-full" aria-busy="true">
        <div className="flex h-12 items-center px-2 md:hidden">
          <MobileMenuButton />
        </div>
      </div>
    );
  return (
    <SaveStatusProvider>
      <CommentsProvider key={query.data.id} pageId={query.data.id}>
        {query.data.settings.board ? (
          <BoardBody page={query.data} />
        ) : (
          <PageBody page={query.data} />
        )}
      </CommentsProvider>
    </SaveStatusProvider>
  );
}

function PageBody({ page }: { page: PageDto }) {
  const t = useTranslations('page');
  const ws = page.workspaceId;
  const actions = usePageActions(ws);
  const locked = !!page.settings.locked;
  // Phase 10: ansehen und kommentieren sind schreibgeschützt
  const editable = !page.deletedAt && !locked && page.canEdit;
  const comments = useCommentsUi();
  const canComment = !page.deletedAt && atLeastLevel(page.level, 'comment');
  const font = page.settings.font ?? 'default';
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<PageEditorHandle>(null);

  // Strg/Cmd+P (Druckansicht) steckt in lib/shortcuts.ts

  return (
    <div className="flex min-h-full flex-col">
      <PageTopbar page={page} />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <PageBanners page={page} />

          {page.cover && (
            <PageCoverView
              cover={page.cover}
              workspaceId={ws}
              pageTitle={page.title}
              editable={editable}
              onChange={(cover) => actions.update.mutate({ id: page.id, cover })}
            />
          )}

          <div
            data-editor-area
            className={cn(
              'mx-auto w-full flex-1 px-6 pb-[30vh] sm:px-24',
              page.settings.fullWidth || page.kind === 'DATABASE' ? 'max-w-none' : 'max-w-[900px]',
              font === 'serif' && 'font-serif',
              font === 'mono' && 'font-mono',
              page.settings.smallText ? 'text-[14px]' : 'text-[16px]',
            )}
          >
            <div
              className={cn(
                'group/header relative',
                page.cover ? (page.icon ? '-mt-[42px]' : 'pt-6') : page.icon ? 'pt-16' : 'pt-24',
              )}
            >
              {page.icon && (
                <IconPicker
                  workspaceId={ws}
                  hasIcon
                  onSelect={(icon) => editable && actions.update.mutate({ id: page.id, icon })}
                >
                  <button
                    type="button"
                    disabled={!editable}
                    aria-label={t('changeIcon')}
                    className="mb-2 flex size-[78px] items-center justify-center rounded-lg hover:bg-hover disabled:hover:bg-transparent"
                    data-testid="page-icon"
                  >
                    <PageIcon icon={page.icon} size={72} />
                  </button>
                </IconPicker>
              )}
              {editable && (
                <div className="flex h-7 gap-1 text-[14px] text-fg-subtle opacity-0 transition-opacity focus-within:opacity-100 group-hover/header:opacity-100 touch:h-9 touch:opacity-100">
                  {!page.icon && (
                    <IconPicker
                      workspaceId={ws}
                      hasIcon={false}
                      onSelect={(icon) => actions.update.mutate({ id: page.id, icon })}
                    >
                      <button
                        type="button"
                        className="flex items-center gap-1.5 rounded-md px-1.5 hover:bg-hover"
                      >
                        <SmilePlus className="size-4" />
                        {t('addIcon')}
                      </button>
                    </IconPicker>
                  )}
                  {!page.cover && (
                    <button
                      type="button"
                      onClick={() =>
                        actions.update.mutate({
                          id: page.id,
                          cover: randomCover(),
                        })
                      }
                      className="flex items-center gap-1.5 rounded-md px-1.5 hover:bg-hover"
                    >
                      <ImageIcon className="size-4" />
                      {t('addCover')}
                    </button>
                  )}
                </div>
              )}
              <TitleEditor
                ref={titleRef}
                value={page.title}
                readOnly={!editable}
                placeholder={t('untitled')}
                onSave={(title) => actions.update.mutate({ id: page.id, title })}
                onEnter={() => editorRef.current?.focusStart()}
              />
            </div>

            {page.journal && !page.deletedAt && <DayNav ws={ws} nav={page.journal} />}
            {page.kind !== 'DATABASE' && !page.settings.hideBacklinks && (
              <Backlinks pageId={page.id} workspaceId={ws} />
            )}
            {page.kind === 'DATABASE_ROW' && page.databaseId && (
              <RowProperties
                databaseId={page.databaseId}
                rowId={page.id}
                editable={editable}
                onComment={canComment && comments ? () => comments.setOpen(true) : undefined}
              />
            )}
            {page.kind === 'DATABASE_ROW' && (
              <SchoolRowPanel ws={ws} rowId={page.id} editable={editable} />
            )}
            {page.kind === 'PAGE' && !page.deletedAt && <SchoolOverview ws={ws} pageId={page.id} />}
            <div className="mt-2">
              {page.kind === 'DATABASE' ? (
                <DatabaseView databaseId={page.id} mode="page" editable={!page.deletedAt} />
              ) : (
                <PageEditor
                  findable
                  ref={editorRef}
                  page={page}
                  editable={editable}
                  onComment={canComment ? comments?.startComment : undefined}
                  emptyHint={
                    page.kind === 'DATABASE_ROW' && page.databaseId ? (
                      <RowEmptyHint databaseId={page.databaseId} workspaceId={ws} />
                    ) : undefined
                  }
                />
              )}
            </div>
          </div>
        </div>
        <CommentsPanel page={page} />
      </div>
    </div>
  );
}

/** Whiteboard: füllt den ganzen Platz unter der Kopfzeile */
function BoardBody({ page }: { page: PageDto }) {
  return (
    <div className="flex h-full flex-col" data-testid="board-page">
      <PageTopbar page={page} />
      <PageBanners page={page} />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <BoardView
            page={page}
            editable={!page.deletedAt && !page.settings.locked && page.canEdit}
          />
        </div>
        <CommentsPanel page={page} />
      </div>
    </div>
  );
}

/** Hinweise über der Seite: im Papierkorb, archiviert */
function PageBanners({ page }: { page: PageDto }) {
  const t = useTranslations('page');
  const ws = page.workspaceId;
  const router = useRouter();
  const actions = usePageActions(ws);
  return (
    <>
      {page.deletedAt && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-3 bg-[var(--c-red)] px-4 py-2 text-[14px] text-white"
          data-testid="trash-banner"
        >
          {t('inTrash')}
          <button
            type="button"
            onClick={() => actions.restore.mutate(page.id)}
            className="rounded-md border border-white/60 px-2 py-0.5 hover:bg-white/15"
          >
            {t('restore')}
          </button>
          <button
            type="button"
            onClick={() =>
              actions.deletePermanently.mutate(page.id, {
                onSuccess: () => {
                  // Lokale Kopie im Browser mit entfernen
                  void clearLocalCopy(page.id);
                  router.push(`/w/${ws}`);
                },
              })
            }
            className="rounded-md border border-white/60 px-2 py-0.5 hover:bg-white/15"
          >
            {t('deletePermanently')}
          </button>
        </div>
      )}
      {page.archivedAt && !page.deletedAt && (
        <div
          role="status"
          className="flex items-center justify-center gap-3 bg-[var(--cb-yellow)] px-4 py-2 text-[14px] text-fg"
        >
          {t('archivedBanner')}
          <button
            type="button"
            onClick={() => actions.archive.mutate({ id: page.id, archived: false })}
            className="rounded-md border border-border px-2 py-0.5 hover:bg-hover"
          >
            {t('unarchive')}
          </button>
        </div>
      )}
    </>
  );
}
