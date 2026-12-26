'use client';

import type { PageDto, PageSettings } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Archive,
  CalendarPlus,
  ArrowLeft,
  ArrowRight,
  PanelLeft,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowUpLeft,
  AtSign,
  CornerDownRight,
  Copy,
  Download,
  GalleryVerticalEnd,
  History,
  LayoutTemplate,
  Link2,
  Lock,
  MessageCircleQuestion,
  MoreHorizontal,
  Presentation,
  Printer,
  Replace,
  Sparkles,
  Star,
  Trash2,
  Type,
  Undo2,
  Waypoints,
  Redo2,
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
import { historyState, redoInPage, undoInPage, wordCount } from '@/lib/editor-registry';
import { useKbd } from '@/lib/keys';
import { qk } from '@/lib/query-keys';
import { pickPage } from '@/lib/quick-search-store';
import { toggleSidebar } from '@/lib/sidebar-store';
import { toolHref } from '@/lib/tools';
import { useIsTouch } from '@/lib/touch';
import { IconButton } from '../ui/icon-button';
import { Sheet, SheetGroup, SheetItem } from '../ui/sheet';
import { Switch } from '../ui/switch';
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
import { OPEN_FIND_EVENT } from '../editor/find-replace';
import { useMe } from '../app/providers';
import { MobileMenuButton } from '../app/mobile-bar';
import { CommentsToggle } from '../comments/comments-panel';
import { showMentions } from './backlinks';
import { PageAiDialog, useQuiz, type PageAiKind } from '../assistant/page-ai';
import { useAiTarget } from '@/lib/assistant';

const FONTS = ['default', 'serif', 'mono'] as const;

/** Wie in Notion: Seitenleiste ein-/ausblenden, Zurück und Vor (nur auf größeren Bildschirmen) */
export function NavButtons() {
  const t = useTranslations('sidebar');
  const router = useRouter();
  const kbd = useKbd();
  return (
    <div className="hidden shrink-0 items-center gap-0.5 md:flex">
      <Tooltip label={`${t('toggleSidebar')} (${kbd('Mod+\\')})`}>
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
  const { update, favorite, archive, trash, move } = usePageActions(ws);
  const touch = useIsTouch();
  const [sheetOpen, setSheetOpen] = useState(false);
  // Whiteboards haben eine eigene Leiste; was nur für Text gilt, entfällt im Menü
  const board = !!page.settings.board;
  const canUndo =
    !board && page.kind !== 'DATABASE' && !page.deletedAt && !page.settings.locked && page.canEdit;
  const canMove = page.level === 'full' && (page.kind === 'PAGE' || page.kind === 'DATABASE');
  // 1.3.9: Sperren und Entsperren nur mit vollen Rechten
  const canLock = page.level === 'full' && !page.deletedAt;
  const graphHref = `${toolHref(ws, 'graph')}?page=${page.id}`;
  const hasMentions = !board && page.kind !== 'DATABASE' && !page.settings.hideBacklinks;
  const kbd = useKbd();
  const [hist, setHist] = useState({ undo: false, redo: false });
  const [words, setWords] = useState<number | null>(null);
  const refreshHist = () => {
    setHist(historyState(page.id));
    setWords(wordCount(page.id));
  };
  const undo = () => {
    if (!undoInPage(page.id)) toast.message(t('nothingToUndo'));
    refreshHist();
  };
  const redo = () => {
    if (!redoInPage(page.id)) toast.message(t('nothingToRedo'));
    refreshHist();
  };
  const historyButtons = (big: boolean) => (
    <div className={cn(big ? 'grid grid-cols-2 gap-3 mb-3' : 'flex gap-1 px-1 pb-1')}>
      {(
        [
          ['undo', Undo2, undo, hist.undo, 'Mod+Z'],
          ['redo', Redo2, redo, hist.redo, 'Mod+Shift+Z'],
        ] as const
      ).map(([key, Icon, run, can, keys]) => (
        <button
          key={key}
          type="button"
          onClick={run}
          disabled={!can}
          title={`${t(key)} (${kbd(keys)})`}
          className={cn(
            'flex min-w-0 items-center justify-center gap-1 disabled:opacity-40',
            big
              ? 'h-12 rounded-xl bg-bg text-[16px] active:bg-pressed'
              : 'h-8 flex-auto rounded-md px-1 text-[14px] hover:bg-hover',
          )}
          data-testid={`${big ? 'sheet' : 'page'}-${key}`}
        >
          <Icon className={cn('shrink-0', big ? 'size-5' : 'size-4')} />
          <span className="truncate">{t(key)}</span>
        </button>
      ))}
    </div>
  );
  const moveTo = async () => {
    setSheetOpen(false);
    const target = await pickPage('move');
    if (!target || target === page.id) return;
    move.mutate({ id: page.id, parentId: target }, { onSuccess: () => toast.success(t('moved')) });
  };
  const setSetting = (patch: PageSettings) => update.mutate({ id: page.id, settings: patch });
  const th = useTranslations('history');
  const me = useMe();
  const guest = !!me.user.isGuest;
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

  const subscribe = () => router.push(`/w/${ws}/settings/integrations?calendar=${page.id}`);
  // Karteikarten: die Seite ist ein Stapel, gelernt wird unter Werkzeuge
  const tk = useTranslations('cards');
  const canDeck = !board && page.canEdit && (page.kind === 'PAGE' || page.kind === 'DATABASE_ROW');
  const setDeck = (deck: boolean) =>
    update.mutate(
      { id: page.id, settings: { deck } },
      {
        onSuccess: () => {
          void qc.invalidateQueries({ queryKey: qk.cards(ws) });
          if (deck) toast.success(tk('deckOn'), { description: tk('deckHint') });
        },
      },
    );

  // KI nur mit eingerichtetem Anbieter und nur, wo es Text gibt
  const ta = useTranslations('assistant.page');
  const hasAi = !!useAiTarget() && !board && page.kind !== 'DATABASE' && !page.deletedAt;
  const [ai, setAi] = useState<PageAiKind | null>(null);
  const startQuiz = useQuiz(page);
  const aiItems = [
    ['summarize', Sparkles, () => setAi('summary')],
    ['makeCards', GalleryVerticalEnd, () => setAi('cards')],
    ['quiz', MessageCircleQuestion, () => void startQuiz()],
  ] as const;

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
    <header className="sticky top-0 z-10 flex h-12 items-center gap-2 bg-bg/80 px-3 touch:bg-bg/95 backdrop-blur-xl backdrop-saturate-150 print:hidden">
      <MobileMenuButton className="-ml-1 -mr-1.5" />
      <NavButtons />
      <nav aria-label={t('breadcrumbs')} className="flex min-w-0 flex-1 items-center text-[14px]">
        {crumbs.map((c, i) => (
          <span
            key={c.id}
            className={cn(
              'min-w-0 items-center',
              // Schmaler Bildschirm: nur die direkte Oberseite (als Symbol) und die Seite selbst
              i < crumbs.length - 2 ? 'hidden sm:flex' : 'flex',
              i < crumbs.length - 1 && 'shrink-0 sm:shrink',
            )}
          >
            {i > 0 && (
              <span
                className={cn('px-1 text-fg-subtle', i === crumbs.length - 2 && 'hidden sm:inline')}
              >
                /
              </span>
            )}
            <Link
              href={pageHref(ws, c.id)}
              className={cn(
                'flex min-w-0 items-center gap-1.5 rounded-full px-2 py-0.5 hover:bg-hover',
                i === crumbs.length - 1 ? 'text-fg' : 'text-fg-muted',
              )}
              aria-current={i === crumbs.length - 1 ? 'page' : undefined}
            >
              <PageIcon icon={c.icon} size={16} />
              <span
                className={cn(
                  'max-w-[180px] truncate',
                  i < crumbs.length - 1 && 'sr-only sm:not-sr-only',
                )}
              >
                {c.title || tc('untitled')}
              </span>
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
          {/* 1.3.8: Gäste über Freigabelinks bekommen weder Teilen, Favoriten noch das Seitenmenü */}
          {!guest && (
            <>
              {page.settings.deck && (
                <Tooltip label={tk('learnPage')}>
                  <IconButton
                    aria-label={tk('learnPage')}
                    className="size-7"
                    onClick={() => router.push(`${toolHref(ws, 'cards')}/learn?deck=${page.id}`)}
                    data-testid="page-learn"
                  >
                    <GalleryVerticalEnd />
                  </IconButton>
                </Tooltip>
              )}
              {(page.kind === 'PAGE' || page.kind === 'DATABASE') && <SharePopover page={page} />}
              <Tooltip label={page.isFavorite ? t('unfavorite') : t('favorite')}>
                <IconButton
                  aria-label={page.isFavorite ? t('unfavorite') : t('favorite')}
                  aria-pressed={page.isFavorite}
                  onClick={() => favorite.mutate({ id: page.id, on: !page.isFavorite })}
                  className="size-7"
                >
                  <Star
                    className={cn(
                      page.isFavorite && 'fill-[var(--c-yellow)] text-[var(--c-yellow)]',
                    )}
                  />
                </IconButton>
              </Tooltip>
              {touch && (
                <IconButton
                  aria-label={t('menu')}
                  className="size-7"
                  onClick={() => {
                    refreshHist();
                    setSheetOpen(true);
                  }}
                  data-testid="page-menu-sheet-trigger"
                >
                  <MoreHorizontal />
                </IconButton>
              )}
              <Sheet
                open={sheetOpen}
                onClose={() => setSheetOpen(false)}
                label={t('menu')}
                testId="page-sheet"
              >
                <div className={cn('mb-3 grid grid-cols-3 gap-2', board && 'hidden')}>
                  {FONTS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSetting({ font: f })}
                      className={cn(
                        'flex flex-col items-center rounded-xl bg-bg py-2 active:bg-pressed',
                        (page.settings.font ?? 'default') === f && 'text-accent ring-2 ring-accent',
                      )}
                    >
                      <span
                        className={cn(
                          'text-[24px] leading-tight',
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
                <SheetGroup>
                  {(
                    [
                      [
                        'smallText',
                        Type,
                        !!page.settings.smallText,
                        (v: boolean) => setSetting({ smallText: v }),
                      ],
                      [
                        'fullWidth',
                        ArrowLeftRight,
                        !!page.settings.fullWidth,
                        (v: boolean) => setSetting({ fullWidth: v }),
                      ],
                      [
                        'lock',
                        Lock,
                        !!page.settings.locked,
                        (v: boolean) => setSetting({ locked: v }),
                      ],
                      [
                        'showBacklinks',
                        ArrowUpLeft,
                        !page.settings.hideBacklinks,
                        (v: boolean) => setSetting({ hideBacklinks: !v }),
                      ],
                      ['deck', GalleryVerticalEnd, !!page.settings.deck, setDeck],
                    ] as const
                  )
                    .filter(
                      ([key]) =>
                        (key !== 'lock' || canLock) &&
                        (key !== 'deck' || canDeck) &&
                        (!board || key === 'lock'),
                    )
                    .map(([key, Icon, on, set]) => (
                      <label key={key} className="flex h-12 items-center gap-3 px-4 text-[16px]">
                        <Icon className="size-5 shrink-0 opacity-80" />
                        <span className="flex-1">{t(key)}</span>
                        <Switch checked={on} onCheckedChange={set} data-testid={`sheet-${key}`} />
                      </label>
                    ))}
                </SheetGroup>
                {canUndo && historyButtons(true)}
                {hasAi && (
                  <SheetGroup>
                    {aiItems.map(([key, icon, run]) => (
                      <SheetItem
                        key={key}
                        icon={icon}
                        onClick={() => {
                          setSheetOpen(false);
                          run();
                        }}
                        testId={`sheet-ai-${key}`}
                      >
                        {ta(key)}
                      </SheetItem>
                    ))}
                  </SheetGroup>
                )}
                <SheetGroup>
                  <SheetItem
                    icon={Star}
                    onClick={() => favorite.mutate({ id: page.id, on: !page.isFavorite })}
                  >
                    {page.isFavorite ? t('unfavorite') : t('favorite')}
                  </SheetItem>
                  <SheetItem
                    icon={Link2}
                    onClick={() => {
                      setSheetOpen(false);
                      void copyLink();
                    }}
                  >
                    {t('copyLink')}
                  </SheetItem>
                  <SheetItem icon={Waypoints} onClick={() => router.push(graphHref)}>
                    {t('showInGraph')}
                  </SheetItem>
                  {hasMentions && (
                    <SheetItem
                      icon={AtSign}
                      onClick={() => {
                        setSheetOpen(false);
                        showMentions();
                      }}
                    >
                      {t('findMentions')}
                    </SheetItem>
                  )}
                  {page.kind === 'DATABASE' && (
                    <SheetItem icon={CalendarPlus} onClick={subscribe} testId="page-calendar-feed">
                      {t('calendarFeed')}
                    </SheetItem>
                  )}
                  <SheetItem
                    icon={Copy}
                    onClick={() => {
                      setSheetOpen(false);
                      void duplicate();
                    }}
                  >
                    {tx('duplicate')}
                  </SheetItem>
                  {canMove && (
                    <SheetItem
                      icon={CornerDownRight}
                      onClick={() => void moveTo()}
                      testId="sheet-move-to"
                    >
                      {t('moveTo')}
                    </SheetItem>
                  )}
                  {page.kind !== 'DATABASE' && !board && (
                    <SheetItem
                      icon={Presentation}
                      onClick={() => router.push(`/present/${page.id}`)}
                    >
                      {tx('present')}
                    </SheetItem>
                  )}
                  {page.kind !== 'DATABASE' && !board && (
                    <SheetItem icon={Waypoints} onClick={() => router.push(`/mindmap/${page.id}`)}>
                      {tx('mindmap')}
                    </SheetItem>
                  )}
                  {page.kind !== 'DATABASE' && !board && (
                    <SheetItem
                      icon={Replace}
                      onClick={() => {
                        setSheetOpen(false);
                        window.dispatchEvent(new Event(OPEN_FIND_EVENT));
                      }}
                    >
                      {tx('find')}
                    </SheetItem>
                  )}
                  {page.kind !== 'DATABASE' && (
                    <SheetItem
                      icon={History}
                      onClick={() => {
                        setSheetOpen(false);
                        setHistoryOpen(true);
                      }}
                    >
                      {th('title')}
                    </SheetItem>
                  )}
                  {!page.settings.locked && (
                    <SheetItem
                      icon={Trash2}
                      destructive
                      onClick={() => {
                        setSheetOpen(false);
                        trash.mutate(page.id);
                      }}
                    >
                      {t('trash')}
                    </SheetItem>
                  )}
                </SheetGroup>
                <SheetGroup>
                  <SheetItem
                    icon={Download}
                    onClick={() =>
                      window.location.assign(`/api/pages/${page.id}/export?format=markdown`)
                    }
                  >
                    {tx('exportMarkdown')}
                  </SheetItem>
                  <SheetItem
                    icon={Download}
                    onClick={() =>
                      window.location.assign(`/api/pages/${page.id}/export?format=html`)
                    }
                  >
                    {tx('exportHtml')}
                  </SheetItem>
                  <SheetItem
                    icon={Download}
                    onClick={() =>
                      window.location.assign(`/api/pages/${page.id}/export?format=obsidian`)
                    }
                  >
                    {tx('exportObsidian')}
                  </SheetItem>
                  <SheetItem icon={Printer} onClick={() => router.push(`/print/${page.id}`)}>
                    {tx('print')}
                  </SheetItem>
                </SheetGroup>
              </Sheet>
              <Menu onOpenChange={(o) => o && refreshHist()}>
                <MenuTrigger asChild>
                  <IconButton aria-label={t('menu')} className={cn('size-7', touch && 'hidden')}>
                    <MoreHorizontal />
                  </IconButton>
                </MenuTrigger>
                <MenuContent align="end" className="w-[280px]">
                  {canUndo && (
                    <>
                      {historyButtons(false)}
                      <MenuSeparator />
                    </>
                  )}
                  {!board && <MenuLabel>{t('style')}</MenuLabel>}
                  <div className={cn('grid grid-cols-3 gap-1 px-1 pb-1', board && 'hidden')}>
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
                  {!board && (
                    <MenuCheckboxItem
                      icon={Type}
                      checked={!!page.settings.smallText}
                      onCheckedChange={(v) => setSetting({ smallText: v })}
                    >
                      {t('smallText')}
                    </MenuCheckboxItem>
                  )}
                  {!board && (
                    <MenuCheckboxItem
                      checked={!!page.settings.fullWidth}
                      onCheckedChange={(v) => setSetting({ fullWidth: v })}
                    >
                      {t('fullWidth')}
                    </MenuCheckboxItem>
                  )}
                  {canLock && (
                    <MenuCheckboxItem
                      icon={Lock}
                      checked={!!page.settings.locked}
                      onCheckedChange={(v) => setSetting({ locked: v })}
                    >
                      {t('lock')}
                    </MenuCheckboxItem>
                  )}
                  {!board && (
                    <MenuCheckboxItem
                      icon={ArrowUpLeft}
                      checked={!page.settings.hideBacklinks}
                      onCheckedChange={(v) => setSetting({ hideBacklinks: !v })}
                    >
                      {t('showBacklinks')}
                    </MenuCheckboxItem>
                  )}
                  {canDeck && (
                    <MenuCheckboxItem
                      icon={GalleryVerticalEnd}
                      checked={!!page.settings.deck}
                      onCheckedChange={setDeck}
                      data-testid="page-deck"
                    >
                      {t('deck')}
                    </MenuCheckboxItem>
                  )}
                  {hasAi && (
                    <>
                      <MenuSeparator />
                      {aiItems.map(([key, icon, run]) => (
                        <MenuItem
                          key={key}
                          icon={icon}
                          onSelect={run}
                          data-testid={`page-ai-${key}`}
                        >
                          {ta(key)}
                        </MenuItem>
                      ))}
                    </>
                  )}
                  <MenuSeparator />
                  <MenuItem icon={Link2} onSelect={() => void copyLink()}>
                    {t('copyLink')}
                  </MenuItem>
                  <MenuItem
                    icon={Waypoints}
                    onSelect={() => router.push(graphHref)}
                    data-testid="show-in-graph"
                  >
                    {t('showInGraph')}
                  </MenuItem>
                  {hasMentions && (
                    <MenuItem icon={AtSign} onSelect={showMentions} data-testid="find-mentions">
                      {t('findMentions')}
                    </MenuItem>
                  )}
                  {page.kind === 'DATABASE' && (
                    <MenuItem
                      icon={CalendarPlus}
                      onSelect={subscribe}
                      data-testid="page-calendar-feed"
                    >
                      {t('calendarFeed')}
                    </MenuItem>
                  )}
                  {canMove && (
                    <MenuItem
                      icon={CornerDownRight}
                      onSelect={() => void moveTo()}
                      data-testid="page-move-to"
                    >
                      {t('moveTo')}
                    </MenuItem>
                  )}
                  {page.kind !== 'DATABASE' && !board && (
                    <>
                      <MenuItem
                        icon={Presentation}
                        shortcut={kbd('Mod+Alt+P')}
                        onSelect={() => router.push(`/present/${page.id}`)}
                        data-testid="page-present"
                      >
                        {tx('present')}
                      </MenuItem>
                      <MenuItem
                        icon={Waypoints}
                        onSelect={() => router.push(`/mindmap/${page.id}`)}
                        data-testid="page-mindmap"
                      >
                        {tx('mindmap')}
                      </MenuItem>
                      <MenuItem
                        icon={Replace}
                        shortcut={kbd('Ctrl+H')}
                        onSelect={() => window.dispatchEvent(new Event(OPEN_FIND_EVENT))}
                        data-testid="page-find"
                      >
                        {tx('find')}
                      </MenuItem>
                    </>
                  )}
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
                    onSelect={() =>
                      window.location.assign(`/api/pages/${page.id}/export?format=html`)
                    }
                  >
                    {tx('exportHtml')}
                  </MenuItem>
                  <MenuItem
                    icon={Download}
                    onSelect={() =>
                      window.location.assign(`/api/pages/${page.id}/export?format=obsidian`)
                    }
                    data-testid="export-obsidian"
                  >
                    {tx('exportObsidian')}
                  </MenuItem>
                  {page.kind === 'DATABASE' && (
                    <MenuItem
                      icon={Download}
                      onSelect={() =>
                        window.location.assign(`/api/databases/${page.id}/export.csv`)
                      }
                      data-testid="export-csv"
                    >
                      {tx('exportCsv')}
                    </MenuItem>
                  )}
                  <MenuItem
                    icon={Printer}
                    shortcut={kbd('Mod+P')}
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
                  {!page.settings.locked && (
                    <MenuItem icon={Trash2} destructive onSelect={() => trash.mutate(page.id)}>
                      {t('trash')}
                    </MenuItem>
                  )}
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
                    {words !== null && (
                      <>
                        <br />
                        <span data-testid="word-count">{t('wordCount', { count: words })}</span>
                      </>
                    )}
                  </div>
                </MenuContent>
              </Menu>
            </>
          )}
        </>
      )}
      {ai && <PageAiDialog page={page} kind={ai} canInsert={canUndo} onClose={() => setAi(null)} />}
      <HistoryDialog page={page} open={historyOpen} onOpenChange={setHistoryOpen} />
    </header>
  );
}
