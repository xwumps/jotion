'use client';

import type { PageDto, PageSettings } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  PanelLeft,
  ArrowRightLeft,
  ArrowUpLeft,
  Copy,
  Download,
  History,
  LayoutTemplate,
  Link2,
  Lock,
  MoreHorizontal,
  Printer,
  Star,
  Trash2,
  Type,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DuplicateResultDto } from '@jotion/shared';
import { apiPost, apiPut, errorMessage } from '@/lib/api-client';
import { invalidateTree } from '@/lib/hooks';
import { toast } from 'sonner';
import { pageHref, relativeTime } from '@/lib/format';
import { usePageActions } from '@/lib/hooks';
import { toggleSidebar } from '@/lib/sidebar-store';
import { IconButton } from '../ui/icon-button';
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from '../ui/menu';
import { Tooltip } from '../ui/tooltip';
import { SaveIndicator } from '../editor/save-status';
import { PageIcon } from './page-icon';
import { SharePopover } from './share-popover';
import { HistoryDialog } from './history-dialog';
import { PresenceAvatars } from './presence-avatars';
import { useMe } from '../app/providers';
import { CommentsToggle } from '../comments/comments-panel';

const FONTS = ['default', 'serif', 'mono'] as const;

/** Wie in Notion: Seitenleiste ein-/ausblenden, Zurück und Vor (nur auf größeren Bildschirmen) */
export function NavButtons() {
  const t = useTranslations('sidebar');
  const router = useRouter();
  return (
    <div className="hidden shrink-0 items-center gap-0.5 md:flex">
      <Tooltip label={`${t('toggleSidebar')} (Strg \\)`}>
        <IconButton
          onClick={toggleSidebar}
          aria-label={t('toggleSidebar')}
          className="size-8 [&_svg]:size-[18px]"
          data-testid="toggle-sidebar"
        >
          <PanelLeft />
        </IconButton>
      </Tooltip>
      <IconButton
        onClick={() => router.back()}
        aria-label={t('back')}
        className="size-8 [&_svg]:size-[18px]"
      >
        <ArrowLeft />
      </IconButton>
      <IconButton
        onClick={() => router.forward()}
        aria-label={t('forward')}
        className="size-8 [&_svg]:size-[18px]"
      >
        <ArrowRight />
      </IconButton>
    </div>
  );
}

export function PageTopbar({ page }: { page: PageDto }) {
  const t = useTranslations('page');
  const tc = useTranslations('common');
  const tx = useTranslations('contentPage');
  const tt = useTranslations('templates');
  const router = useRouter();
  const qc = useQueryClient();
  const locale = useLocale();
  const ws = page.workspaceId;
  const { update, favorite, archive, trash } = usePageActions(ws);
  const setSetting = (patch: PageSettings) => update.mutate({ id: page.id, settings: patch });
  const th = useTranslations('history');
  const me = useMe();
  const otherWorkspaces = me.workspaces.filter((w) => w.id !== ws);
  const moveToWorkspace = async (target: { id: string; name: string }) => {
    if (!window.confirm(t('moveWorkspaceConfirm', { name: target.name }))) return;
    try {
      await apiPost(`/pages/${page.id}/move-workspace`, { workspaceId: target.id, scope: 'TEAM' });
      invalidateTree(qc, ws);
      toast.success(t('movedWorkspace', { name: target.name }));
      router.push(pageHref(target.id, page.id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const [historyOpen, setHistoryOpen] = useState(false);
  const crumbs = [...page.breadcrumbs, { id: page.id, title: page.title, icon: page.icon }];

  const copyLink = async () => {
    await navigator.clipboard.writeText(
      new URL(pageHref(ws, page.id), window.location.origin).toString(),
    );
    toast.success(t('linkCopied'));
  };

  const duplicate = async () => {
    const pending = toast.loading(tx('duplicating'));
    try {
      const res = await apiPost<DuplicateResultDto>(`/pages/${page.id}/duplicate`);
      invalidateTree(qc, ws);
      toast.success(tx('duplicated', { count: res.pages }), { id: pending });
      router.push(pageHref(ws, res.id));
    } catch (err) {
      toast.error(errorMessage(err), { id: pending });
    }
  };

  return (
    <header className="sticky top-0 z-10 flex h-12 items-center gap-2 bg-bg/80 px-3 backdrop-blur-xl backdrop-saturate-150 print:hidden">
      <NavButtons />
      <nav aria-label={t('breadcrumbs')} className="flex min-w-0 flex-1 items-center text-[14px]">
        {crumbs.map((c, i) => (
          <span key={c.id} className="flex min-w-0 items-center">
            {i > 0 && <span className="px-1 text-fg-subtle">/</span>}
            <Link
              href={pageHref(ws, c.id)}
              className={cn(
                'flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-hover',
                i === crumbs.length - 1 ? 'text-fg' : 'text-fg-muted',
              )}
              aria-current={i === crumbs.length - 1 ? 'page' : undefined}
            >
              <PageIcon icon={c.icon} size={16} />
              <span className="max-w-[180px] truncate">{c.title || tc('untitled')}</span>
            </Link>
          </span>
        ))}
        {page.settings.locked && (
          <span className="ml-2 flex items-center gap-1 text-[12px] text-fg-subtle">
            <Lock className="size-3" />
            {t('locked')}
          </span>
        )}
      </nav>
      <span
        className="hidden sm:inline"
        title={t('edited', { time: relativeTime(page.lastEditedAt, locale) })}
      >
        <SaveIndicator />
      </span>
      <PresenceAvatars pageId={page.id} />
      {!page.deletedAt && (
        <>
          {page.kind !== 'DATABASE' && <CommentsToggle page={page} />}
          {(page.kind === 'PAGE' || page.kind === 'DATABASE') && <SharePopover page={page} />}
          <Tooltip label={page.isFavorite ? t('unfavorite') : t('favorite')}>
            <IconButton
              aria-label={page.isFavorite ? t('unfavorite') : t('favorite')}
              aria-pressed={page.isFavorite}
              onClick={() => favorite.mutate({ id: page.id, on: !page.isFavorite })}
              className="size-7"
            >
              <Star
                className={cn(page.isFavorite && 'fill-[var(--c-yellow)] text-[var(--c-yellow)]')}
              />
            </IconButton>
          </Tooltip>
          <Menu>
            <MenuTrigger asChild>
              <IconButton aria-label={t('menu')} className="size-7">
                <MoreHorizontal />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="end" className="w-[260px]">
              <MenuLabel>{t('style')}</MenuLabel>
              <div className="grid grid-cols-3 gap-1 px-1 pb-1">
                {FONTS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSetting({ font: f })}
                    className={cn(
                      'flex flex-col items-center rounded-md py-1.5 hover:bg-hover',
                      (page.settings.font ?? 'default') === f && 'bg-active text-accent',
                    )}
                  >
                    <span
                      className={cn(
                        'text-[22px] leading-tight',
                        f === 'serif' && 'font-serif',
                        f === 'mono' && 'font-mono',
                      )}
                    >
                      Ag
                    </span>
                    <span className="text-[12px] text-fg-muted">{t(`font.${f}`)}</span>
                  </button>
                ))}
              </div>
              <MenuCheckboxItem
                icon={Type}
                checked={!!page.settings.smallText}
                onCheckedChange={(v) => setSetting({ smallText: v })}
              >
                {t('smallText')}
              </MenuCheckboxItem>
              <MenuCheckboxItem
                checked={!!page.settings.fullWidth}
                onCheckedChange={(v) => setSetting({ fullWidth: v })}
              >
                {t('fullWidth')}
              </MenuCheckboxItem>
              <MenuCheckboxItem
                icon={Lock}
                checked={!!page.settings.locked}
                onCheckedChange={(v) => setSetting({ locked: v })}
              >
                {t('lock')}
              </MenuCheckboxItem>
              <MenuCheckboxItem
                icon={ArrowUpLeft}
                checked={!page.settings.hideBacklinks}
                onCheckedChange={(v) => setSetting({ hideBacklinks: !v })}
              >
                {t('showBacklinks')}
              </MenuCheckboxItem>
              <MenuSeparator />
              <MenuItem icon={Link2} onSelect={() => void copyLink()}>
                {t('copyLink')}
              </MenuItem>
              {page.kind !== 'DATABASE' && (
                <MenuItem icon={History} onSelect={() => setHistoryOpen(true)}>
                  {th('title')}
                </MenuItem>
              )}
              <MenuItem icon={Copy} onSelect={() => void duplicate()}>
                {tx('duplicate')}
              </MenuItem>
              {(page.kind === 'PAGE' || page.kind === 'DATABASE') && (
                <MenuCheckboxItem
                  icon={LayoutTemplate}
                  checked={page.isTemplate}
                  onCheckedChange={(v) =>
                    void apiPut(`/pages/${page.id}/template`, { isTemplate: v })
                      .then(() => {
                        toast.success(v ? tt('savedAsTemplate') : tt('removedTemplate'));
                        void qc.invalidateQueries({ queryKey: ['page', page.id] });
                        void qc.invalidateQueries({ queryKey: ['templates', ws] });
                      })
                      .catch((e: unknown) => toast.error(errorMessage(e)))
                  }
                >
                  {tt('asTemplate')}
                </MenuCheckboxItem>
              )}
              {/* Phase 12: Export (Seite samt Unterseiten als ZIP, Datenbank als CSV) */}
              <MenuItem
                icon={Download}
                onSelect={() =>
                  window.location.assign(`/api/pages/${page.id}/export?format=markdown`)
                }
                data-testid="export-markdown"
              >
                {tx('exportMarkdown')}
              </MenuItem>
              <MenuItem
                icon={Download}
                onSelect={() => window.location.assign(`/api/pages/${page.id}/export?format=html`)}
              >
                {tx('exportHtml')}
              </MenuItem>
              {page.kind === 'DATABASE' && (
                <MenuItem
                  icon={Download}
                  onSelect={() => window.location.assign(`/api/databases/${page.id}/export.csv`)}
                  data-testid="export-csv"
                >
                  {tx('exportCsv')}
                </MenuItem>
              )}
              <MenuItem
                icon={Printer}
                shortcut="Strg+P"
                onSelect={() => router.push(`/print/${page.id}`)}
              >
                {tx('print')}
              </MenuItem>
              {page.level === 'full' &&
                (page.kind === 'PAGE' || page.kind === 'DATABASE') &&
                otherWorkspaces.map((w) => (
                  <MenuItem
                    key={w.id}
                    icon={ArrowRightLeft}
                    onSelect={() => void moveToWorkspace(w)}
                  >
                    {t('moveToWorkspace', { name: w.name })}
                  </MenuItem>
                ))}
              <MenuItem
                icon={Archive}
                onSelect={() => archive.mutate({ id: page.id, archived: !page.archivedAt })}
              >
                {page.archivedAt ? t('unarchive') : t('archive')}
              </MenuItem>
              <MenuItem icon={Trash2} destructive onSelect={() => trash.mutate(page.id)}>
                {t('trash')}
              </MenuItem>
              <MenuSeparator />
              <div className="px-2 py-1 text-[12px] leading-relaxed text-fg-subtle">
                {t('createdBy', {
                  name: page.createdBy.name,
                  time: relativeTime(page.createdAt, locale),
                })}
                <br />
                {t('editedBy', {
                  name: page.lastEditedBy.name,
                  time: relativeTime(page.lastEditedAt, locale),
                })}
              </div>
            </MenuContent>
          </Menu>
        </>
      )}
      <HistoryDialog page={page} open={historyOpen} onOpenChange={setHistoryOpen} />
    </header>
  );
}
