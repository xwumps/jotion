'use client';

import type { HocuspocusProvider } from '@hocuspocus/provider';
import { useRouter } from 'next/navigation';
import { DOC_FRAGMENT, jotionExtensions, revealInTabs } from '@jotion/editor';
import { atLeastLevel, type PageDto, type PageSummaryDto } from '@jotion/shared';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { Selection } from '@tiptap/pm/state';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '@jotion/ui';
import { useLocale, useTranslations } from 'next-intl';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { toast } from 'sonner';
import type { PageDto as CreatedPage } from '@jotion/shared';
import { apiPost, apiPut, errorMessage } from '@/lib/api-client';
import { registerEditor } from '@/lib/editor-registry';
import { invalidateTree } from '@/lib/hooks';
import { useAiTarget } from '@/lib/assistant';
import { setPresence, userColor, type PresenceUser } from '@/lib/presence-store';
import { useMe } from '../app/providers';
import { pickPage } from '@/lib/quick-search-store';
import { EditorBubbleMenu } from './bubble-menu';
import { MobileToolbar } from './mobile-toolbar';
import { BlockHandle } from './block-handle';
import { openPageSession, type PageSession } from './collab-client';
import { aiSpot, type AiSpot } from './ai-spot';
import { EditorAi } from './editor-ai';
import { BLOCK_COMMANDS, type CommandContext } from './commands';
import { nodeViewOverrides } from './node-views';
import { TouchIslandGuard } from './touch-island-guard';
import { createTaskCheckers, refreshTaskCheckers, type TaskCheckerState } from './task-checkers';
import { useMembers } from '../database/use-database';
import { tagHref } from '@/lib/tools';
import { createTags } from './tags';
import { useTrackSaveState } from './save-status';
import { createSlashCommand, type SlashLabels } from './slash-menu';
import { FindBar, FindReplace } from './find-replace';
import { PasteHandler } from '@jotion/editor/paste';
import { BlockSelectionLayer } from './block-selection-layer';
import { formatMentionDate } from './content-views';
import { EditorPageContext } from './editor-context';
import { createMediaPaste } from './media-paste';
import { createEmojiSuggestion } from './emoji-menu';
import { createMentionSuggestion, type MentionLabels } from './mention-menu';
import { TableMenu } from './table-menu';
import { SyncedPaste } from './synced-block-view';
import { startVoiceNote } from './widgets/voice-note';
import { ReadonlyCommentButton } from './readonly-comment-button';

export interface PageEditorHandle {
  focusStart: () => void;
}

interface Props {
  page: PageDto;
  editable: boolean;
  /** Phase 10: Kommentar zur Auswahl beginnen (fehlt ohne Kommentarrecht) */
  onComment?: (blockId: string, quote: string) => void;
  /** Hinweis unter einem leeren Dokument (z. B. Zeilen-Vorlage anlegen) */
  emptyHint?: ReactNode;
  /** Suchen und Ersetzen (nur in der Seitenansicht, nicht im Seitenfenster einer Zeile) */
  findable?: boolean;
}

/** Bindet eine Seite an ihr Yjs-Dokument. Neue Sitzung je Seite (key = pageId). */
export const PageEditor = forwardRef<PageEditorHandle, Props>(function PageEditor(
  { page, editable, onComment, emptyHint, findable },
  ref,
) {
  const [session, setSession] = useState<PageSession | null>(null);

  useEffect(() => {
    let cancelled = false;
    const s = openPageSession(page.id);
    // Editor erst erzeugen, wenn der Inhalt da ist. Sonst schreibt der leere Startabsatz
    // (mit Block-ID) sich ins Dokument und jede Seite würde bei jedem Öffnen länger.
    void waitForInitialContent(s).then(() => {
      if (!cancelled) setSession(s);
    });
    return () => {
      cancelled = true;
      setSession(null);
      s.destroy();
    };
  }, [page.id]);

  if (!session) return <div className="min-h-[200px]" aria-busy="true" />;
  return (
    <EditorInner
      ref={ref}
      page={page}
      editable={editable}
      onComment={onComment}
      emptyHint={emptyHint}
      findable={findable}
      session={session}
    />
  );
});

const EditorInner = forwardRef<PageEditorHandle, Props & { session: PageSession }>(
  function EditorInner({ page, editable, onComment, emptyHint, findable, session }, ref) {
    const t = useTranslations('editor');
    const tm = useTranslations('contentBlocks.mention');
    const locale = useLocale();
    const tdb = useTranslations('databaseCommands');
    const tw = useTranslations('widgets.tabs');
    const qc = useQueryClient();
    const [scope, setScope] = useState<'read-write' | 'readonly' | null>(null);
    const me = useMe();
    const router = useRouter();
    usePresenceSync(page.id, session);
    const canWrite = editable && scope !== 'readonly';
    useTrackSaveState(session.provider, editable);

    useEffect(() => {
      const p: HocuspocusProvider = session.provider;
      const onAuth = ({ scope: s }: { scope: 'read-write' | 'readonly' }) => setScope(s);
      p.on('authenticated', onAuth);
      return () => void p.off('authenticated', onAuth);
    }, [session.provider]);

    // Labels und Kontext über Refs, damit die Editor-Instanz nicht bei jedem Render neu entsteht
    const labelsRef = useRef<SlashLabels>(null!);
    labelsRef.current = {
      // Datenbank-Befehle (Phase 4) haben eigene Übersetzungen im Namespace databaseCommands
      label: (id) => {
        if (id.startsWith('database')) return tdb(`${id}.label`);
        // Farbbefehle: "color-red" bzw. "bg-red"
        const color = /^(color|bg)-(\w+)$/.exec(id);
        if (color)
          return color[1] === 'bg'
            ? t('colorCommandBackground', { color: t(`colors.${color[2]}`) })
            : t(`colors.${color[2]}`);
        return t(`commands.${id}.label`);
      },
      description: (id) => {
        if (id.startsWith('database')) return tdb(`${id}.description`);
        if (id.startsWith('color-')) return t('colorCommandText');
        if (id.startsWith('bg-')) return t('colorCommandBackgroundHint');
        return t(`commands.${id}.description`);
      },
      empty: t('noCommands'),
      heading: t('blocks'),
      group: (g) => t(`commandGroups.${g}`),
    };
    const emojiLabelRef = useRef('');
    emojiLabelRef.current = t('emojiMenu');
    const localeRef = useRef(locale);
    localeRef.current = locale;
    const mentionLabelsRef = useRef<MentionLabels>(null!);
    mentionLabelsRef.current = {
      people: tm('people'),
      pages: tm('pages'),
      dates: tm('dates'),
      empty: tm('empty'),
      today: tm('today'),
      tomorrow: tm('tomorrow'),
      yesterday: tm('yesterday'),
      untitled: t('untitled'),
      newPage: tm('newPage'),
      newSubpage: (title) => tm('newSubpage', { title }),
      newPrivatePage: (title) => tm('newPrivatePage', { title }),
      createLinked: (title) => tm('createLinked', { title }),
      privateHint: tm('privateHint'),
      formatDate: (iso) => formatMentionDate(iso, locale),
      createPage: async (where, title) => {
        try {
          const created = await apiPost<{ id: string }>(
            `/workspaces/${page.workspaceId}/pages`,
            where === 'child' ? { parentId: page.id, title } : { scope: 'PRIVATE', title },
          );
          invalidateTree(qc, page.workspaceId);
          return created.id;
        } catch (err) {
          toast.error(errorMessage(err));
          return null;
        }
      },
    };
    const aiOn = !!useAiTarget() && canWrite;
    const [ai, setAi] = useState<AiSpot | null>(null);
    const editorRef = useRef<Editor | null>(null);
    const openAi = () => {
      if (!editorRef.current) return;
      const spot = aiSpot(
        editorRef.current,
        page.workspaceId,
        (id) => qc.getQueryData<PageSummaryDto>(['pageSummary', id])?.title,
      );
      if (spot) setAi(spot);
      else toast.message(t('aiNotHere'));
    };
    const ctxRef = useRef<CommandContext>(null!);
    ctxRef.current = {
      writeWithAi: aiOn ? openAi : undefined,
      createSyncedBlock: async () => {
        try {
          const res = await apiPost<{ pageId: string }>(`/pages/${page.id}/synced-blocks`);
          return res.pageId;
        } catch (err) {
          toast.error(errorMessage(err));
          return null;
        }
      },
      createSubpage: async () => {
        try {
          const child = await apiPost<CreatedPage>(`/workspaces/${page.workspaceId}/pages`, {
            parentId: page.id,
            insertBlock: false,
          });
          invalidateTree(qc, page.workspaceId);
          return child.id;
        } catch (err) {
          toast.error(errorMessage(err));
          return null;
        }
      },
      pickPage,
      recordVoice: (e, range) => startVoiceNote(e, range, page.workspaceId),
      tabTitles: () => [1, 2].map((n) => tw('newTitle', { n })),
      createChart: async (databaseId) => {
        try {
          const view = await apiPost<{ id: string }>(`/databases/${databaseId}/views`, {
            name: t('chartViewName'),
            type: 'chart',
          });
          void qc.invalidateQueries({ queryKey: ['db', databaseId] });
          return view.id;
        } catch (err) {
          toast.error(errorMessage(err));
          return null;
        }
      },
      createDatabase: async ({ inline, sourceDatabaseId }) => {
        try {
          const db = await apiPost<{ id: string }>(`/workspaces/${page.workspaceId}/databases`, {
            parentId: page.id,
            inline,
            sourceDatabaseId,
            insertBlock: false,
          });
          invalidateTree(qc, page.workspaceId);
          return db.id;
        } catch (err) {
          toast.error(errorMessage(err));
          return null;
        }
      },
    };

    // 1.3.9: Stufe "interagieren" hakt To-dos über die API ab, der Editor bleibt schreibgeschützt
    const taskToggleRef = useRef<(id: string, checked: boolean) => boolean>(() => false);
    taskToggleRef.current = (id, checked) => {
      const locked = Boolean(page.settings.locked);
      if (page.deletedAt || locked || !atLeastLevel(page.level, 'interact')) return false;
      apiPut(`/pages/${page.id}/tasks/${encodeURIComponent(id)}`, { checked }).catch((err) => {
        // Haken zurücksetzen, der Server hat nichts geändert
        const box = document.querySelector<HTMLInputElement>(
          `li[data-id="${CSS.escape(id)}"] > label input[type="checkbox"]`,
        );
        if (box) box.checked = !checked;
        toast.error(errorMessage(err));
      });
      return true;
    };

    // 1.3.9: Wer geteilte To-dos abgehakt hat
    const people = useMembers(page.workspaceId);
    const checkersRef = useRef<TaskCheckerState>({ enabled: false, me: '', names: new Map() });
    checkersRef.current = {
      enabled: page.sharedForInteraction,
      me: me.user.id,
      names: new Map(
        (people.data ?? []).map((m) => [m.userId, { name: m.name, guest: !!m.guest }]),
      ),
    };

    // Klick auf #tag: alle Seiten damit (Gäste haben keine Werkzeuge)
    const openTagRef = useRef<((tag: string) => void) | null>(null);
    openTagRef.current = me.user.isGuest
      ? null
      : (tag) => router.push(tagHref(page.workspaceId, tag));

    const extensions = useMemo(
      () =>
        jotionExtensions({
          collaborative: true,
          userId: me.user.id,
          onReadOnlyTaskToggle: (id, checked) => taskToggleRef.current(id, checked),
          overrides: nodeViewOverrides,
          placeholder: (type, level) =>
            type === 'heading' || (type === 'detailsSummary' && level)
              ? t('placeholderHeading', { level: level ?? 1 })
              : type === 'paragraph'
                ? t('placeholder')
                : type === 'detailsSummary'
                  ? t('placeholderToggle')
                  : '',
          extra: [
            Collaboration.configure({ document: session.doc, field: 'default' }),
            createTaskCheckers(() => checkersRef.current),
            TouchIslandGuard,
            createTags(() => openTagRef.current),
            // Phase 10: Live-Cursor und Auswahl anderer Personen
            CollaborationCaret.configure({
              provider: session.provider,
              user: { userId: me.user.id, name: me.user.name, color: userColor(me.user.id) },
            }),
            FindReplace,
            createSlashCommand(
              () => labelsRef.current,
              () => ctxRef.current,
            ),
            PasteHandler,
            SyncedPaste,
            createMediaPaste(() => page.workspaceId),
            createMentionSuggestion(
              () => page.workspaceId,
              () => mentionLabelsRef.current,
            ),
            createMentionSuggestion(
              () => page.workspaceId,
              () => mentionLabelsRef.current,
              'pageLink',
            ),
            createEmojiSuggestion(
              () => emojiLabelRef.current,
              () => localeRef.current,
            ),
          ],
        }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [session.doc],
    );

    const editor = useEditor(
      {
        extensions,
        editable: canWrite,
        immediatelyRender: false,
        editorProps: {
          // Große Dokumente: content-visibility für Blöcke außerhalb des Sichtbereichs (content.css)
          attributes: (state) => ({
            class: state.doc.childCount > LARGE_DOC_BLOCKS ? 'jt-editor jt-large' : 'jt-editor',
            'data-testid': 'editor',
            spellcheck: 'true',
            'aria-label': t('ariaLabel'),
          }),
        },
      },
      [extensions],
    );

    editorRef.current = editor;

    useEffect(() => {
      if (editor && editor.isEditable !== canWrite) editor.setEditable(canWrite);
    }, [editor, canWrite]);

    useEffect(() => {
      if (editor && !editor.isDestroyed) refreshTaskCheckers(editor.view);
    }, [editor, people.data, page.sharedForInteraction]);

    useImperativeHandle(
      ref,
      () => ({
        focusStart: () => {
          if (!editor) return;
          // Tiptaps focus() wirkt erst im nächsten Frame; sofort fokussieren, damit
          // direkt folgende Tastendrücke nicht noch im Titel landen
          editor.commands.setTextSelection(Selection.atStart(editor.state.doc).from);
          editor.view.focus();
          editor.commands.focus('start');
        },
      }),
      [editor],
    );

    useScrollToHashBlock(editor, session);
    // Für "Rückgängig" im Seitenmenü
    useEffect(() => (editor ? registerEditor(page.id, editor) : undefined), [editor, page.id]);

    const pageCtx = useMemo(
      () => ({ workspaceId: page.workspaceId, pageId: page.id }),
      [page.workspaceId, page.id],
    );
    const blockUrl = (id: string) =>
      `${window.location.origin}/w/${page.workspaceId}/p/${page.id}#${id}`;

    return (
      <EditorPageContext.Provider value={pageCtx}>
        <div className={cn('relative', !canWrite && 'jt-readonly')}>
          {editor && canWrite && (
            <EditorBubbleMenu
              editor={editor}
              onComment={onComment}
              onAi={aiOn ? openAi : undefined}
            />
          )}
          {editor && !canWrite && onComment && (
            <ReadonlyCommentButton editor={editor} onComment={onComment} />
          )}
          {editor && canWrite && (
            <BlockHandle editor={editor} ctx={ctxRef.current} blockUrl={blockUrl} />
          )}
          {editor && canWrite && <TableMenu editor={editor} />}
          {editor && canWrite && (
            <MobileToolbar editor={editor} onComment={onComment} onAi={aiOn ? openAi : undefined} />
          )}
          {editor && ai && <EditorAi editor={editor} spot={ai} onClose={() => setAi(null)} />}
          {editor && canWrite && <BlockSelectionLayer editor={editor} />}
          {editor && findable && <FindBar editor={editor} editable={canWrite} />}
          <EditorContent editor={editor} />
          {editor && canWrite && (emptyHint || page.kind === 'PAGE') && (
            <EmptyHint editor={editor}>
              {emptyHint ?? <Starter editor={editor} ctx={ctxRef} />}
            </EmptyHint>
          )}
        </div>
      </EditorPageContext.Provider>
    );
  },
);

/** Womit viele Seiten anfangen; alles andere steht im Slash-Menü */
const STARTERS = ['todo', 'bullet', 'table', 'database', 'image'];

function Starter({ editor, ctx }: { editor: Editor; ctx: RefObject<CommandContext> }) {
  const t = useTranslations('editor');
  const tdb = useTranslations('databaseCommands');
  return (
    <div className="pointer-events-none absolute inset-x-0 top-11 flex flex-wrap items-center gap-1.5">
      {STARTERS.map((id) => {
        const c = BLOCK_COMMANDS.find((x) => x.id === id)!;
        return (
          <button
            key={id}
            type="button"
            onClick={() => void c.run(editor, null, ctx.current)}
            className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] text-fg-muted hover:bg-hover touch:h-10 touch:px-4"
            data-testid={`starter-${id}`}
          >
            <c.icon className="size-4" strokeWidth={1.75} aria-hidden />
            {id === 'database' ? tdb('database.label') : t(`commands.${id}.label`)}
          </button>
        );
      })}
    </div>
  );
}

/** Zeigt den Hinweis nur, solange das Dokument leer ist. */
function EmptyHint({ editor, children }: { editor: Editor; children: ReactNode }) {
  const [empty, setEmpty] = useState(editor.isEmpty);
  useEffect(() => {
    const update = () => setEmpty(editor.isEmpty);
    update();
    editor.on('update', update);
    return () => {
      editor.off('update', update);
    };
  }, [editor]);
  if (!empty) return null;
  return (
    <div className="mt-1 px-0.5 text-[14px] text-fg-subtle" data-testid="empty-hint">
      {children}
    </div>
  );
}

/** Phase 10: Personen auf der Seite aus dem Awareness-Zustand (ohne doppelte Tabs). */
export function usePresenceSync(pageId: string, session: PageSession) {
  useEffect(() => {
    const awareness = session.provider.awareness;
    if (!awareness) return;
    const update = () => {
      const seen = new Map<string, PresenceUser>();
      for (const s of awareness.getStates().values()) {
        const u = (s as { user?: Partial<PresenceUser> }).user;
        if (u?.userId && u.name && !seen.has(u.userId))
          seen.set(u.userId, { userId: u.userId, name: u.name, color: u.color ?? '#999' });
      }
      setPresence(pageId, [...seen.values()]);
    };
    update();
    awareness.on('change', update);
    return () => {
      awareness.off('change', update);
      setPresence(pageId, []);
    };
  }, [pageId, session]);
}

/** Springt zu #<block-id> aus der URL, sobald der Inhalt geladen ist, und hebt den Block kurz hervor. */
function useScrollToHashBlock(editor: Editor | null, session: PageSession) {
  useEffect(() => {
    if (!editor) return;
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    let done = false;
    const tryScroll = () => {
      if (done) return;
      const el = editor.view.dom.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (el) {
        done = true;
        revealInTabs(editor.view, el);
        el.scrollIntoView({ block: 'center' });
        el.classList.add('jt-flash');
        setTimeout(() => el.classList.remove('jt-flash'), 2000);
      }
    };
    tryScroll();
    session.provider.on('synced', tryScroll);
    void session.localReady.then(tryScroll);
    return () => void session.provider.off('synced', tryScroll);
  }, [editor, session]);
}

const LARGE_DOC_BLOCKS = 200;

const OFFLINE_START_TIMEOUT_MS = 4000;

/**
 * Wartet auf den ersten Inhalt: Server synchronisiert, oder lokale Kopie mit Inhalt geladen
 * (sofort offline arbeitsfähig). Ohne beides (offline und noch nie geöffnet) nach kurzer Zeit.
 */
export function waitForInitialContent(
  s: PageSession,
  hasContent = () => s.doc.getXmlFragment(DOC_FRAGMENT).length > 0,
): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      s.provider.off('synced', finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, OFFLINE_START_TIMEOUT_MS);
    if (s.provider.synced) return finish();
    s.provider.on('synced', finish);
    void s.localReady.then(() => {
      if (hasContent()) finish();
    });
  });
}
