'use client';

import type {
  AiActionDto,
  AiChatDetailDto,
  AiChatDto,
  AiMessageDto,
  AiNote,
  AiSourceDto,
  AiStreamEvent,
  AiTargetDto,
} from '@jotion/shared';
import { AI_MESSAGE_MAX } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUp,
  Check,
  Copy,
  FileText,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { streamAi, useAiError, useAiStatus } from '@/lib/assistant';
import { pageHref } from '@/lib/format';
import { invalidateTree } from '@/lib/hooks';
import { qk } from '@/lib/query-keys';
import { toolHref } from '@/lib/tools';
import { isTouchDevice } from '@/lib/touch';
import { AppIcon } from '../tools/app-icon';
import { ToolPage } from '../tools/tool-page';
import { IconButton } from '../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
import { Sheet } from '../ui/sheet';
import { AiDots, ErrorBox } from './ai-bits';
import { AiTargetHint } from './ai-target';
import { AiText } from './ai-text';

/** Laufende Antwort: gehört zu einem Chat und läuft weiter, wenn man einen anderen ansieht */
interface Live {
  chatId: string;
  /** Neue Nachricht, die der Server schon hat, die Abfrage aber noch nicht */
  question: string | null;
  text: string;
  tool: { name: string; query?: string } | null;
  sources: AiSourceDto[];
  actions: AiActionDto[];
}
const IDEAS = ['find', 'summary', 'plan', 'explain'] as const;

export function AssistantView({ ws }: { ws: string }) {
  const t = useTranslations('assistant');
  const status = useAiStatus();
  const router = useRouter();
  const qc = useQueryClient();
  const explain = useAiError();
  const chatId = useSearchParams().get('chat');
  const [listOpen, setListOpen] = useState(false);
  const [live, setLive] = useState<Live | null>(null);
  const [failed, setFailed] = useState<{ chatId: string | null; text: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const target = status.data?.active ?? null;

  const chats = useQuery({
    queryKey: qk.aiChats(ws),
    queryFn: () => apiGet<AiChatDto[]>(`/assistant/chats?workspace=${ws}`),
  });
  const chat = useQuery({
    queryKey: qk.aiChat(chatId ?? ''),
    queryFn: () => apiGet<AiChatDetailDto>(`/assistant/chats/${chatId}`),
    enabled: !!chatId,
  });

  // Seite verlassen hält die Antwort an, der Server behält den Text bis dahin
  useEffect(() => () => abort.current?.abort(), []);

  const open = useCallback(
    (id: string | null) => {
      setListOpen(false);
      router.push(`${toolHref(ws, 'assistant')}${id ? `?chat=${id}` : ''}`);
    },
    [router, ws],
  );

  /** Sendet eine Nachricht (oder erzeugt die letzte Antwort neu) und zeigt die Antwort laufend */
  const ask = async (id: string, question: string | null) => {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setFailed(null);
    const start = { chatId: id, question, text: '', tool: null, sources: [], actions: [] };
    setLive(start);
    if (question === null)
      qc.setQueryData<AiChatDetailDto>(qk.aiChat(id), (c) => c && withoutAnswer(c));
    let next: Live = start;
    let frame = 0;
    const show = () => {
      frame = 0;
      if (abort.current === ctrl) setLive(next);
    };
    const onEvent = (e: AiStreamEvent) => {
      if (e.type === 'text') next = { ...next, text: next.text + e.delta, tool: null };
      else if (e.type === 'tool') next = { ...next, tool: e };
      else if (e.type === 'source') next = { ...next, sources: [...next.sources, e.source] };
      else if (e.type === 'action') next = { ...next, actions: [...next.actions, e.action] };
      else if (e.type === 'error') setFailed({ chatId: id, text: explain(e) });
      // Höchstens einmal je Bild neu zeichnen, auch wenn der Text in vielen Stücken kommt
      frame ||= requestAnimationFrame(show);
    };
    let rejected = false;
    try {
      await streamAi(
        `/chats/${id}/${question === null ? 'regenerate' : 'messages'}`,
        question === null ? {} : { text: question },
        onEvent,
        ctrl.signal,
      );
    } catch (err) {
      if (!ctrl.signal.aborted) {
        rejected = true;
        setFailed({ chatId: id, text: explain(err) });
      }
    }
    cancelAnimationFrame(frame);
    await settle(id);
    if (abort.current === ctrl) {
      abort.current = null;
      setLive(null);
    }
    return !rejected;
  };

  /** Gespeicherten Stand holen, bevor die laufende Fassung verschwindet */
  const settle = async (id: string) => {
    const c = await apiGet<AiChatDetailDto>(`/assistant/chats/${id}`).catch(() => null);
    if (c) qc.setQueryData(qk.aiChat(id), c);
    void qc.invalidateQueries({ queryKey: qk.aiChats(ws) });
    // Tageslimit
    void qc.invalidateQueries({ queryKey: qk.aiStatus });
  };

  /** Der Server beendet die Antwort und schickt noch, was er gespeichert hat */
  const stop = (id: string) =>
    apiPost(`/assistant/chats/${id}/stop`).catch(() => abort.current?.abort());

  const send = async (text: string): Promise<boolean> => {
    let id = chatId;
    if (!id) {
      try {
        id = (await apiPost<AiChatDto>('/assistant/chats', { workspaceId: ws })).id;
      } catch (err) {
        toast.error(errorMessage(err));
        return false;
      }
      router.replace(`${toolHref(ws, 'assistant')}?chat=${id}`);
    }
    return ask(id, text);
  };

  const list = (
    <ChatList
      ws={ws}
      chats={chats.data ?? []}
      current={chatId}
      onOpen={open}
      onDeleted={(id) => {
        if (live?.chatId === id) abort.current?.abort();
        if (id === chatId) open(null);
      }}
    />
  );
  const here = live && live.chatId === chatId ? live : null;
  const messages = chat.data?.messages ?? [];
  const last = messages.at(-1);
  const empty = !here && !messages.length;
  const quiz = chat.data?.mode === 'quiz';
  const error = failed && failed.chatId === chatId ? failed.text : null;

  let content: ReactNode;
  if (status.isPending || (chatId && chat.isPending && !here)) content = <div className="flex-1" />;
  else if (status.isError || (chatId && chat.isError))
    content = (
      <p className="m-auto max-w-sm p-6 text-center text-[14px] text-fg-muted">
        {t(chat.isError ? 'gone' : 'errors.other')}
      </p>
    );
  else if (!target && empty) content = <Setup ws={ws} />;
  else
    content = (
      <>
        {empty ? (
          <Welcome
            page={quiz ? chat.data!.page : null}
            ws={ws}
            onPick={(text) => void send(text)}
          />
        ) : (
          <Messages
            ws={ws}
            messages={messages}
            live={here}
            onRegenerate={
              target && !live && last && chatId ? () => void ask(chatId, null) : undefined
            }
            error={error}
          />
        )}
        {empty && error && <ErrorBox>{error}</ErrorBox>}
        {target ? (
          <Composer
            target={target}
            limit={!status.data?.own ? (status.data?.shared ?? null) : null}
            busy={!!live}
            running={!!here}
            onSend={send}
            onStop={() => live && void stop(live.chatId)}
          />
        ) : (
          <p className="sticky bottom-0 bg-bg py-4 text-center text-[13px] text-fg-muted">
            {t('offHint')}{' '}
            <Link href={`/w/${ws}/settings/assistant`} className="text-accent hover:underline">
              {t('setup.open')}
            </Link>
          </p>
        )}
      </>
    );

  return (
    <ToolPage
      ws={ws}
      id="assistant"
      wide
      actions={
        <>
          <IconButton
            className="size-8 md:hidden"
            aria-label={t('history')}
            onClick={() => setListOpen(true)}
            data-testid="ai-history"
          >
            <History />
          </IconButton>
          <button
            type="button"
            onClick={() => open(null)}
            className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[14px] text-fg-muted hover:bg-hover"
            data-testid="ai-new-chat"
          >
            <Plus className="size-4" aria-hidden />
            <span className="hidden sm:inline">{t('newChat')}</span>
          </button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1">
        {!!chats.data?.length && (
          <aside className="hidden w-60 shrink-0 border-r border-border md:block">
            <div className="sticky top-0 max-h-dvh overflow-y-auto p-2">{list}</div>
          </aside>
        )}
        <div className="mx-auto flex w-full min-w-0 max-w-[760px] flex-1 flex-col px-4 sm:px-6">
          {content}
        </div>
      </div>
      <Sheet
        open={listOpen}
        onClose={() => setListOpen(false)}
        label={t('history')}
        testId="ai-history-sheet"
      >
        {chats.data?.length ? (
          list
        ) : (
          <p className="p-6 text-center text-[14px] text-fg-muted">{t('noChats')}</p>
        )}
      </Sheet>
    </ToolPage>
  );
}

/** Ohne die letzte Antwort (sie entsteht gerade neu) */
const withoutAnswer = (c: AiChatDetailDto): AiChatDetailDto => ({
  ...c,
  messages: c.messages.slice(0, c.messages.findLastIndex((m) => m.role === 'user') + 1),
});

// ------------------------------------------------------------------ Verlauf

function ChatList({
  ws,
  chats,
  current,
  onOpen,
  onDeleted,
}: {
  ws: string;
  chats: AiChatDto[];
  current: string | null;
  onOpen: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const t = useTranslations('assistant');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: qk.aiChats(ws) });
  const rename = async (id: string, title: string) => {
    setEditing(null);
    if (!title.trim()) return;
    await apiPatch(`/assistant/chats/${id}`, { title }).catch((e) => toast.error(errorMessage(e)));
    void refresh();
  };
  const remove = async (id: string) => {
    if (!window.confirm(t('deleteConfirm'))) return;
    try {
      await apiDelete(`/assistant/chats/${id}`);
      onDeleted(id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
    void refresh();
  };
  return (
    <nav aria-label={t('history')} className="flex flex-col gap-px" data-testid="ai-chats">
      <p className="px-2 pb-1 pt-1.5 text-[12px] font-medium text-fg-subtle">{t('history')}</p>
      {chats.map((c) => (
        <div
          key={c.id}
          className={cn(
            'group flex h-8 items-center rounded-md pr-1 text-[14px] touch:h-11',
            c.id === current ? 'bg-active' : 'hover:bg-hover',
          )}
          data-testid="ai-chat"
        >
          {editing === c.id ? (
            <input
              autoFocus
              defaultValue={c.title}
              maxLength={200}
              aria-label={t('rename')}
              onBlur={(e) => void rename(c.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') setEditing(null);
              }}
              className="h-7 min-w-0 flex-1 rounded bg-bg px-2 outline-none ring-1 ring-accent"
              data-testid="ai-chat-title"
            />
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpen(c.id)}
                aria-current={c.id === current ? 'page' : undefined}
                className="h-full min-w-0 flex-1 truncate px-2 text-left"
              >
                {c.title || t('untitled')}
              </button>
              <Menu>
                <MenuTrigger asChild>
                  <IconButton
                    className="size-6 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 touch:size-9 touch:opacity-100"
                    aria-label={t('chatMenu', { title: c.title || t('untitled') })}
                    data-testid="ai-chat-menu"
                  >
                    <MoreHorizontal />
                  </IconButton>
                </MenuTrigger>
                <MenuContent align="end" onCloseAutoFocus={(e) => editing && e.preventDefault()}>
                  <MenuItem icon={Pencil} onSelect={() => setEditing(c.id)}>
                    {t('rename')}
                  </MenuItem>
                  <MenuItem
                    icon={Trash2}
                    destructive
                    onSelect={() => void remove(c.id)}
                    data-testid="ai-chat-delete"
                  >
                    {t('delete')}
                  </MenuItem>
                </MenuContent>
              </Menu>
            </>
          )}
        </div>
      ))}
    </nav>
  );
}

// ------------------------------------------------------------------ Leere Zustände

/** Noch kein Anbieter: erklären, was die KI kann und dass bis dahin nichts den Server verlässt */
function Setup({ ws }: { ws: string }) {
  const t = useTranslations('assistant');
  return (
    <div
      className="m-auto flex max-w-[520px] flex-col items-center py-10 text-center"
      data-testid="ai-setup"
    >
      <AppIcon id="assistant" size={56} />
      <h2 className="mt-5 text-[22px] font-semibold">{t('setup.title')}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">{t('setup.text')}</p>
      <ul className="mt-6 grid w-full gap-2 text-left sm:grid-cols-3">
        {(['anthropic', 'openai', 'ollama'] as const).map((k) => (
          <li key={k} className="rounded-xl border border-border p-3">
            <p className="text-[14px] font-medium">{t(`kinds.${k}`)}</p>
            <p className="mt-1 text-[12px] leading-snug text-fg-muted">{t(`setup.${k}`)}</p>
          </li>
        ))}
      </ul>
      <Link
        href={`/w/${ws}/settings/assistant`}
        className="mt-6 flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover"
        data-testid="ai-setup-open"
      >
        <Settings2 className="size-4" aria-hidden />
        {t('setup.open')}
      </Link>
      <p className="mt-3 text-[12px] text-fg-subtle">{t('setup.privacy')}</p>
    </div>
  );
}

function Welcome({
  ws,
  page,
  onPick,
}: {
  ws: string;
  /** Gesetzt: Abfragen zu dieser Seite */
  page: AiSourceDto | null;
  onPick: (text: string) => void;
}) {
  const t = useTranslations('assistant');
  const card =
    'jt-app-card flex flex-col items-start gap-1 p-4 text-left text-[14px] [--app:var(--c-purple)]';
  return (
    <div className="my-auto flex flex-col items-center py-10 text-center" data-testid="ai-welcome">
      <AppIcon id="assistant" size={56} />
      <h2 className="mt-5 text-[24px] font-semibold">
        {page ? t('quiz.title') : t('welcome.title')}
      </h2>
      <p className="mt-2 max-w-[460px] text-[15px] leading-relaxed text-fg-muted">
        {page ? t('quiz.text') : t('welcome.text')}
      </p>
      {page ? (
        <div className="mt-6 flex flex-col items-center gap-4">
          <SourceChip ws={ws} source={page} />
          <button
            type="button"
            onClick={() => onPick(t('quiz.first'))}
            className="h-10 rounded-lg bg-accent px-5 text-[14px] font-medium text-white hover:bg-accent-hover"
            data-testid="ai-quiz-start"
          >
            {t('quiz.start')}
          </button>
        </div>
      ) : (
        <div className="mt-7 grid w-full gap-2.5 sm:grid-cols-2">
          {IDEAS.map((k) => (
            <button
              key={k}
              type="button"
              className={card}
              onClick={() => onPick(t(`ideas.${k}.prompt`))}
              data-testid={`ai-idea-${k}`}
            >
              <span className="font-medium">{t(`ideas.${k}.title`)}</span>
              <span className="text-[13px] text-fg-muted">{t(`ideas.${k}.prompt`)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Gespräch

function Messages({
  ws,
  messages,
  live,
  onRegenerate,
  error,
}: {
  ws: string;
  messages: AiMessageDto[];
  live: Live | null;
  onRegenerate?: () => void;
  error: string | null;
}) {
  const t = useTranslations('assistant');
  const end = useRef<HTMLDivElement>(null);
  // Mitlaufen, solange man unten ist; wer hochscrollt, liest in Ruhe weiter
  const follow = useRef(true);
  useEffect(() => {
    const scroller = end.current?.closest('main');
    if (!scroller) return;
    const onScroll = () => {
      follow.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);
  const asking = live?.question;
  useEffect(() => {
    if (asking) follow.current = true;
  }, [asking]);
  useEffect(() => {
    const scroller = end.current?.closest('main');
    if (follow.current && scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages, live, error]);

  const last = messages.at(-1);
  // Die Abfrage kann die neue Nachricht schon mitbringen, während die Antwort noch läuft
  const known = last?.role === 'user' && last.text === live?.question;
  return (
    <div className="flex flex-1 flex-col gap-6 py-6" data-testid="ai-messages">
      {messages.map((m) =>
        m.role === 'user' ? (
          <Question key={m.id} text={m.text} />
        ) : (
          <Answer
            key={m.id}
            ws={ws}
            text={m.text}
            sources={m.sources}
            actions={m.actions}
            note={m.note}
            onRegenerate={m === last ? onRegenerate : undefined}
          />
        ),
      )}
      {live && (
        <>
          {live.question !== null && !known && <Question text={live.question} />}
          <Answer ws={ws} {...live} running />
        </>
      )}
      {error && !live && <ErrorBox>{error}</ErrorBox>}
      {!live && last?.role === 'user' && onRegenerate && (
        <button
          type="button"
          onClick={onRegenerate}
          className="flex h-8 items-center gap-1.5 self-start rounded-lg border border-border px-3 text-[13px] hover:bg-hover touch:h-10"
          data-testid="ai-retry"
        >
          <RefreshCw className="size-3.5" aria-hidden />
          {t('retry')}
        </button>
      )}
      <div ref={end} />
    </div>
  );
}

function Question({ text }: { text: string }) {
  return (
    <div
      className="max-w-[85%] self-end whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-active px-4 py-2.5 text-[15px] leading-relaxed"
      data-testid="ai-question"
    >
      {text}
    </div>
  );
}

function Answer({
  ws,
  text,
  sources,
  actions,
  note,
  tool,
  running,
  onRegenerate,
}: {
  ws: string;
  text: string;
  sources: AiSourceDto[];
  actions: AiActionDto[];
  note?: AiNote | null;
  tool?: Live['tool'];
  running?: boolean;
  onRegenerate?: () => void;
}) {
  const t = useTranslations('assistant');
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="flex min-w-0 gap-3" data-testid="ai-answer" aria-busy={running || undefined}>
      <span className="mt-0.5 hidden shrink-0 sm:block">
        <AppIcon id="assistant" size={26} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {text && <AiText text={text} testId="ai-answer-text" />}
        {running && (
          <p
            className="flex items-center gap-2 text-[13px] text-fg-muted"
            role="status"
            data-testid="ai-working"
          >
            {tool?.name === 'search' && <Search className="size-3.5" aria-hidden />}
            {tool &&
              (tool.query ? t('tools.searchFor', { query: tool.query }) : t(`tools.${tool.name}`))}
            {!tool && <span className="sr-only">{t('thinking')}</span>}
            <AiDots />
          </p>
        )}
        {actions.map((a) => (
          <ActionCard key={a.id} ws={ws} action={a} disabled={!!running} />
        ))}
        {sources.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="ai-sources">
            <span className="text-[12px] text-fg-subtle">{t('sources')}</span>
            {sources.map((s) => (
              <SourceChip key={s.id} ws={ws} source={s} />
            ))}
          </div>
        )}
        {note && (
          <p className="text-[13px] text-fg-subtle" data-testid="ai-note">
            {t(`notes.${note}`)}
          </p>
        )}
        {!running && (
          <div className="-ml-1.5 flex gap-0.5">
            {text && <SmallButton icon={copied ? Check : Copy} label={t('copy')} onClick={copy} />}
            {onRegenerate && (
              <SmallButton
                icon={RefreshCw}
                label={t('regenerate')}
                onClick={onRegenerate}
                testId="ai-regenerate"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SmallButton({
  icon: Icon,
  label,
  onClick,
  testId,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[12px] text-fg-subtle hover:bg-hover hover:text-fg touch:h-10 touch:px-3"
      data-testid={testId}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </button>
  );
}

function SourceChip({ ws, source }: { ws: string; source: AiSourceDto }) {
  const t = useTranslations('assistant');
  return (
    <Link
      href={pageHref(ws, source.id)}
      className="flex h-7 max-w-[260px] items-center gap-1.5 rounded-full border border-border px-2.5 text-[13px] hover:bg-hover touch:h-9"
      data-testid="ai-source"
    >
      <FileText className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
      <span className="truncate">{source.title || t('untitledPage')}</span>
    </Link>
  );
}

/** Vorschlag des Assistenten. Erst der Klick hier schreibt etwas. */
function ActionCard({
  ws,
  action: initial,
  disabled,
}: {
  ws: string;
  action: AiActionDto;
  disabled: boolean;
}) {
  const t = useTranslations('assistant');
  const qc = useQueryClient();
  const [action, setAction] = useState(initial);
  const [busy, setBusy] = useState(false);
  const decide = async (accept: boolean) => {
    setBusy(true);
    try {
      const next = await apiPost<AiActionDto>(`/assistant/actions/${action.id}`, { accept });
      setAction(next);
      // Der Chat im Zwischenspeicher zeigt sonst nach dem Zurückkommen wieder die Knöpfe
      void qc.invalidateQueries({ queryKey: ['ai-chat'] });
      if (accept) invalidateTree(qc, ws);
    } catch (e) {
      toast.error(errorMessage(e));
    }
    setBusy(false);
  };
  const create = action.kind === 'create_page';
  const btn = 'h-8 rounded-lg px-3 text-[13px] font-medium disabled:opacity-50 touch:h-10';
  return (
    <section
      className="overflow-hidden rounded-xl border border-border"
      data-testid="ai-action"
      data-state={action.state}
    >
      <header className="flex items-center gap-2 border-b border-border bg-bg-sidebar px-3.5 py-2.5">
        <Sparkles className="size-4 shrink-0 text-[var(--c-purple)]" aria-hidden />
        <div className="min-w-0">
          <p className="text-[12px] text-fg-muted">
            {create
              ? action.parentTitle
                ? t('action.createUnder', { parent: action.parentTitle })
                : t('action.create')
              : t('action.append')}
          </p>
          <p className="truncate text-[14px] font-semibold">{action.title || t('untitledPage')}</p>
        </div>
      </header>
      {action.markdown.trim() && (
        <div className="max-h-72 overflow-y-auto px-3.5 py-3">
          <AiText text={action.markdown} testId="ai-action-preview" />
        </div>
      )}
      <footer className="flex flex-wrap items-center gap-2 border-t border-border px-3.5 py-2.5">
        {action.state === 'pending' ? (
          <>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void decide(true)}
              className={cn(btn, 'bg-accent text-white hover:bg-accent-hover')}
              data-testid="ai-action-accept"
            >
              {create ? t('action.acceptCreate') : t('action.acceptAppend')}
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void decide(false)}
              className={cn(btn, 'text-fg-muted hover:bg-hover')}
              data-testid="ai-action-reject"
            >
              {t('action.reject')}
            </button>
            <span className="text-[12px] text-fg-subtle">{t('action.pending')}</span>
          </>
        ) : action.state === 'done' ? (
          <>
            <Check className="size-4 text-[var(--c-green)]" aria-hidden />
            <span className="text-[13px]">{t(create ? 'action.created' : 'action.appended')}</span>
            {action.pageId && (
              <Link
                href={pageHref(ws, action.pageId)}
                className="ml-auto text-[13px] text-accent hover:underline"
                data-testid="ai-action-open"
              >
                {t('action.open')}
              </Link>
            )}
          </>
        ) : (
          <span className="text-[13px] text-fg-subtle">{t('action.rejected')}</span>
        )}
      </footer>
    </section>
  );
}

// ------------------------------------------------------------------ Eingabe

function Composer({
  target,
  limit,
  busy,
  running,
  onSend,
  onStop,
}: {
  target: AiTargetDto;
  limit: { dailyLimit: number; usedToday: number } | null;
  /** Irgendwo läuft gerade eine Antwort */
  busy: boolean;
  /** Sie läuft in diesem Chat */
  running: boolean;
  onSend: (text: string) => Promise<boolean>;
  onStop: () => void;
}) {
  const t = useTranslations('assistant');
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!isTouchDevice()) field.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);
  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setText('');
    // Abgelehnt, bevor sie gespeichert wurde: Text nicht verlieren
    if (!(await onSend(value))) setText((now) => now || value);
  };
  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="sticky bottom-0 z-10 bg-bg pb-3 pt-2"
    >
      <div className="flex items-end gap-2 rounded-2xl border border-border bg-bg-elevated p-2 pl-4 shadow-[var(--input-shadow)] focus-within:border-[color-mix(in_srgb,var(--c-purple)_60%,transparent)]">
        <textarea
          ref={field}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Auf dem Handy macht Enter eine neue Zeile, gesendet wird mit dem Knopf
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || isTouchDevice())
              return;
            e.preventDefault();
            void submit();
          }}
          rows={1}
          maxLength={AI_MESSAGE_MAX}
          placeholder={t('placeholder')}
          aria-label={t('placeholder')}
          className="max-h-[200px] min-h-8 flex-1 resize-none bg-transparent py-1 text-[15px] leading-6 outline-none placeholder:text-fg-subtle touch:text-[16px]"
          data-testid="ai-input"
        />
        {running ? (
          <button
            type="button"
            onClick={onStop}
            aria-label={t('stop')}
            title={t('stop')}
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-fg text-bg touch:size-10"
            data-testid="ai-stop"
          >
            <Square className="size-3 fill-current" aria-hidden />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!text.trim() || busy}
            aria-label={t('send')}
            title={t('send')}
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-white hover:bg-accent-hover disabled:opacity-40 touch:size-10"
            data-testid="ai-send"
          >
            <ArrowUp className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-1">
        <AiTargetHint target={target} />
        {limit && (
          <span className="text-[12px] text-fg-subtle" data-testid="ai-limit">
            {t('limitUsed', { used: limit.usedToday, limit: limit.dailyLimit })}
          </span>
        )}
      </div>
    </form>
  );
}
