import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type AiAction, type AiChat, type AiMessage } from '@jotion/db';
import {
  aiCreateChatSchema,
  aiDecideSchema,
  aiRenameChatSchema,
  aiSendSchema,
  aiWriteSchema,
  type AiActionDto,
  type AiChatDetailDto,
  type AiChatDto,
  type AiMessageDto,
  type AiNote,
  type AiSourceDto,
  type AiStreamEvent,
} from '@jotion/shared';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { McpService } from '../ai/mcp.service';
import { TOOL_DEFS, type ToolHandlers, type ToolName } from '../ai/mcp.tools';
import { PageMarkdownService } from '../ai/page-markdown.service';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { PermissionService } from '../permissions/permission.service';
import { chatPrompt, quoted, writePrompt } from './prompts';
import {
  ProviderError,
  type ModelMessage,
  type ModelReply,
  type ProviderConfig,
  type ToolCall,
  type ToolSpec,
} from './provider';
import { aiError, AiProvidersService } from './providers.service';

export type Emit = (event: AiStreamEvent) => void;
/** Laufende Antwort; Prüfungen sind da schon durch */
export type AiRun = (emit: Emit, signal: AbortSignal) => Promise<void>;

/** Runden mit Werkzeugen je Antwort */
const MAX_ROUNDS = 8;
const MAX_ACTIONS = 5;
/** Alle Werkzeug-Ergebnisse einer Antwort zusammen (Zeichen) */
const MAX_TOOL_CHARS = 300_000;
const MAX_HISTORY = 60;
const MAX_HISTORY_CHARS = 150_000;
const MAX_PAGE_CHARS = 150_000;
const MAX_PROPOSAL_CHARS = 100_000;

const READ_TOOLS = [
  'search',
  'get_page',
  'list_pages',
  'list_databases',
  'get_database_schema',
  'query_database',
] as const satisfies readonly ToolName[];
type ReadTool = (typeof READ_TOOLS)[number];
/** Schreiben ist nur ein Vorschlag: eigene, engere Eingaben ohne Bereich und Sichtbarkeit */
const PROPOSALS = {
  create_page: z.object({
    title: TOOL_DEFS.create_page.input.shape.title,
    markdown: z.string().max(MAX_PROPOSAL_CHARS).default(''),
    parent_id: TOOL_DEFS.create_page.input.shape.parent_id,
  }),
  append_to_page: z.object({
    page_id: TOOL_DEFS.append_to_page.input.shape.page_id,
    markdown: z.string().trim().min(1).max(MAX_PROPOSAL_CHARS),
  }),
};
type ProposalKind = keyof typeof PROPOSALS;
const isRead = (n: string): n is ReadTool => (READ_TOOLS as readonly string[]).includes(n);
const isProposal = (n: string): n is ProposalKind => n in PROPOSALS;

const schemaOf = (input: z.ZodType): Record<string, unknown> => {
  const { $schema: _, ...schema } = z.toJSONSchema(input, { io: 'input' });
  return schema;
};
const TOOLS: ToolSpec[] = [
  ...READ_TOOLS.map((name) => ({
    name,
    description: TOOL_DEFS[name].description,
    // Gesucht wird im Workspace des Chats, das setzt der Server
    schema: schemaOf(
      'workspace_id' in TOOL_DEFS[name].input.shape
        ? (TOOL_DEFS[name].input as z.ZodObject).omit({ workspace_id: true })
        : TOOL_DEFS[name].input,
    ),
  })),
  {
    name: 'create_page',
    description:
      'Propose a new private page with Markdown content. The user sees the proposal and decides; nothing is created before that.',
    schema: schemaOf(PROPOSALS.create_page),
  },
  {
    name: 'append_to_page',
    description:
      'Propose to add Markdown to the end of an existing page. The user sees the proposal and decides; nothing changes before that.',
    schema: schemaOf(PROPOSALS.append_to_page),
  },
];

const withActions = { actions: { orderBy: { position: 'asc' } } } satisfies Prisma.AiMessageInclude;
type MessageRow = AiMessage & { actions: AiAction[] };
type NewAction = Omit<AiAction, 'messageId' | 'position'>;

/** Chats gehören genau einer Person. Gelesen wird immer mit ihren Rechten. */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger('Assistent');
  /** Laufende Antworten je Chat: eine neue hält die alte an */
  private readonly running = new Map<string, { abort: AbortController; done: Promise<void> }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly providers: AiProvidersService,
    private readonly mcp: McpService,
    private readonly markdown: PageMarkdownService,
    private readonly pages: PagesService,
  ) {}

  // -------------------------------------------------------------- Chats

  async chats(user: AuthUser, workspaceId: string): Promise<AiChatDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.aiChat.findMany({
      where: { userId: user.id, workspaceId },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    return rows.map(chatDto);
  }

  async createChat(user: AuthUser, body: unknown): Promise<AiChatDto> {
    const input = parse(aiCreateChatSchema, body);
    await this.perms.requireMember(user.id, input.workspaceId);
    let title = '';
    if (input.pageId) {
      const { page } = await this.perms.requirePage(user.id, input.pageId);
      if (page.workspaceId !== input.workspaceId) throw notFound('Seite');
      title = page.title.slice(0, 200);
    }
    return chatDto(
      await this.prisma.client.aiChat.create({ data: { userId: user.id, title, ...input } }),
    );
  }

  async chat(user: AuthUser, id: string): Promise<AiChatDetailDto> {
    const chat = await this.requireChat(user, id);
    const [messages, page] = await Promise.all([
      this.prisma.client.aiMessage.findMany({
        where: { chatId: id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: withActions,
      }),
      chat.pageId
        ? this.perms.requirePage(user.id, chat.pageId).then(
            ({ page: p }) => ({ id: p.id, title: p.title }),
            () => null,
          )
        : null,
    ]);
    return { ...chatDto(chat), page, messages: messages.map(messageDto) };
  }

  async rename(user: AuthUser, id: string, body: unknown): Promise<AiChatDto> {
    const { title } = parse(aiRenameChatSchema, body);
    await this.requireChat(user, id);
    return chatDto(await this.prisma.client.aiChat.update({ where: { id }, data: { title } }));
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    await this.requireChat(user, id);
    await this.halt(id);
    await this.prisma.client.aiChat.deleteMany({ where: { id } });
  }

  // -------------------------------------------------------------- Antworten

  /** Nachricht speichern und beantworten */
  async send(user: AuthUser, id: string, body: unknown): Promise<AiRun> {
    const { text } = parse(aiSendSchema, body);
    const chat = await this.requireChat(user, id);
    const provider = await this.providers.acquire(user);
    await this.halt(id);
    await this.prisma.client.$transaction([
      this.prisma.client.aiMessage.create({ data: { chatId: id, role: 'user', text } }),
      this.prisma.client.aiChat.update({
        where: { id },
        data: {
          updatedAt: new Date(),
          ...(chat.title ? {} : { title: text.replace(/\s+/g, ' ').slice(0, 80) }),
        },
      }),
    ]);
    return this.answer(user, chat, provider);
  }

  /** Letzte Antwort verwerfen und die letzte Nachricht noch einmal beantworten */
  async regenerate(user: AuthUser, id: string): Promise<AiRun> {
    const chat = await this.requireChat(user, id);
    const last = await this.prisma.client.aiMessage.findFirst({
      where: { chatId: id, role: 'user' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (!last) throw new AppError('bad_request', 'Noch keine Nachricht');
    const provider = await this.providers.acquire(user);
    await this.halt(id);
    await this.prisma.client.aiMessage.deleteMany({
      where: { chatId: id, role: 'assistant', createdAt: { gte: last.createdAt } },
    });
    return this.answer(user, chat, provider);
  }

  /** Hält die laufende Antwort an und behält den Text bis dahin */
  async stop(user: AuthUser, id: string): Promise<void> {
    await this.requireChat(user, id);
    await this.halt(id);
  }

  /** Schreibhilfe im Editor und auf Seiten; nichts davon wird gespeichert */
  async write(user: AuthUser, body: unknown): Promise<AiRun> {
    const input = parse(aiWriteSchema, body);
    const page = input.pageId ? await this.markdown.read(user, input.pageId) : null;
    if (page && page.markdown.length > MAX_PAGE_CHARS)
      throw aiError('tooLong', 'Diese Seite ist zu lang dafür');
    if (page && !page.markdown.trim())
      throw new AppError('validation_failed', 'Auf dieser Seite steht noch kein Text');
    const { config, refund } = await this.providers.acquire(user);
    const { system, text } = writePrompt(input, user.locale, page);
    return async (emit, signal) => {
      let any = false;
      try {
        const reply = await this.providers.client.run(
          config,
          { system, messages: [{ role: 'user', text }] },
          (delta) => {
            any = true;
            emit({ type: 'text', delta });
          },
          signal,
        );
        if (reply.cut) emit({ type: 'note', note: 'length' });
        emit({ type: 'done' });
      } catch (e) {
        if (!any && !signal.aborted) await refund();
        if (!signal.aborted) this.fail(e, emit);
      }
    };
  }

  // -------------------------------------------------------------- Vorschläge

  /** Vorschlag annehmen (jetzt erst wird geschrieben) oder ablehnen */
  async decide(user: AuthUser, id: string, body: unknown): Promise<AiActionDto> {
    const { accept } = parse(aiDecideSchema, body);
    const action = await this.prisma.client.aiAction.findFirst({
      where: { id, message: { chat: { userId: user.id } } },
      include: { message: { include: { chat: true } } },
    });
    if (!action) throw notFound('Vorschlag');
    await this.requireChat(user, action.message.chatId);
    // Genau ein Klick zählt, auch aus zwei Tabs
    const { count } = await this.prisma.client.aiAction.updateMany({
      where: { id, state: 'pending' },
      data: { state: accept ? 'done' : 'rejected' },
    });
    if (!count) throw new AppError('conflict', 'Über diesen Vorschlag ist schon entschieden');
    if (!accept) return actionDto({ ...action, state: 'rejected' });
    let pageId: string;
    try {
      pageId = await this.perform(user, action.message.chat.workspaceId, action);
    } catch (e) {
      await this.prisma.client.aiAction.updateMany({ where: { id }, data: { state: 'pending' } });
      throw e;
    }
    await this.prisma.client.aiAction.updateMany({ where: { id }, data: { pageId } });
    return actionDto({ ...action, state: 'done', pageId });
  }

  private async perform(user: AuthUser, workspaceId: string, a: AiAction): Promise<string> {
    // Bilder aus KI-Texten würden beim Öffnen fremde Adressen abrufen
    const options = { images: false };
    if (a.kind === 'append_to_page') {
      await this.markdown.append(user, a.targetId!, a.markdown, options);
      return a.targetId!;
    }
    const parent = a.targetId
      ? (await this.perms.requireEditablePage(user.id, a.targetId)).page
      : null;
    const page = await this.pages.create(user, parent?.workspaceId ?? workspaceId, {
      title: a.title,
      parentId: parent?.id,
      scope: 'PRIVATE',
      insertBlock: true,
    });
    if (a.markdown.trim()) await this.markdown.append(user, page.id, a.markdown, options);
    return page.id;
  }

  // -------------------------------------------------------------- Ablauf einer Antwort

  private answer(
    user: AuthUser,
    chat: AiChat,
    { config, refund }: { config: ProviderConfig; refund: () => Promise<void> },
  ): AiRun {
    return async (emit, signal) => {
      const abort = new AbortController();
      const stop = () => abort.abort();
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();
      const done = this.turn(user, chat, config, refund, emit, abort.signal);
      const entry = { abort, done };
      this.running.set(chat.id, entry);
      try {
        await done;
      } finally {
        signal.removeEventListener('abort', stop);
        if (this.running.get(chat.id) === entry) this.running.delete(chat.id);
      }
    };
  }

  private async halt(chatId: string): Promise<void> {
    const r = this.running.get(chatId);
    r?.abort.abort();
    await r?.done.catch(() => undefined);
  }

  private async turn(
    user: AuthUser,
    chat: AiChat,
    config: ProviderConfig,
    refund: () => Promise<void>,
    emit: Emit,
    signal: AbortSignal,
  ): Promise<void> {
    let text = '';
    let note: AiNote | null = null;
    const sources = new Map<string, AiSourceDto>();
    const actions: NewAction[] = [];
    const save = async (): Promise<AiMessageDto | null> => {
      if (!text.trim() && !actions.length) return null;
      try {
        return messageDto(
          await this.prisma.client.aiMessage.create({
            data: {
              chatId: chat.id,
              role: 'assistant',
              text: text.trim(),
              note,
              sources: [...sources.values()] as unknown as Prisma.InputJsonValue,
              actions: { create: actions.map((a, position) => ({ ...a, position })) },
            },
            include: withActions,
          }),
        );
      } catch (e) {
        // Chat inzwischen gelöscht
        if (e instanceof Prisma.PrismaClientKnownRequestError) return null;
        throw e;
      }
    };
    try {
      const messages = await this.history(user, chat);
      const handlers = this.mcp.tools(user);
      let tools = true;
      let budget = MAX_TOOL_CHARS;
      for (let round = 1; ; round++) {
        const system = chatPrompt({
          locale: user.locale,
          today: this.providers.day(),
          quiz: chat.mode === 'quiz',
          tools,
        });
        let fresh = true;
        const onText = (delta: string) => {
          // Text nach einem Werkzeug beginnt als neuer Absatz
          const gap = fresh && text ? '\n\n' : '';
          fresh = false;
          text += gap + delta;
          emit({ type: 'text', delta: gap + delta });
        };
        const finish = round >= MAX_ROUNDS || budget <= 0;
        let reply: ModelReply;
        try {
          reply = await this.providers.client.run(
            config,
            { system, messages, ...(tools ? { tools: TOOLS, finish } : {}) },
            onText,
            signal,
          );
        } catch (e) {
          // Kleine lokale Modelle kennen oft keine Werkzeuge: dann ohne Suche antworten
          if (tools && round === 1 && noTools(e)) {
            tools = false;
            note = 'noTools';
            emit({ type: 'note', note });
            continue;
          }
          throw e;
        }
        if (reply.cut) {
          note = 'length';
          emit({ type: 'note', note });
        }
        if (!reply.calls.length || finish) break;
        const results = [];
        for (const call of reply.calls) {
          signal.throwIfAborted();
          const r = await this.use(user, chat, handlers, call, emit, sources, actions);
          const out = r.text.slice(0, Math.max(0, budget));
          budget -= out.length;
          results.push({
            id: call.id,
            name: call.name,
            text: out.length < r.text.length ? `${out}\n[cut: too much data for one answer]` : out,
            error: r.error,
          });
        }
        messages.push(
          { role: 'assistant', text: reply.text, calls: reply.calls, raw: reply.raw },
          { role: 'tool', results },
        );
      }
      const message = await save();
      if (!message)
        throw new ProviderError('other', 'Der Anbieter hat eine leere Antwort geschickt');
      emit({ type: 'done', message });
    } catch (e) {
      note = signal.aborted ? 'stopped' : 'failed';
      const empty = !text.trim() && !actions.length;
      if (empty && !signal.aborted) await refund();
      const message = await save();
      if (!signal.aborted) this.fail(e, emit);
      if (message || signal.aborted) emit({ type: 'done', ...(message ? { message } : {}) });
    }
  }

  private async use(
    user: AuthUser,
    chat: AiChat,
    handlers: ToolHandlers,
    call: ToolCall,
    emit: Emit,
    sources: Map<string, AiSourceDto>,
    actions: NewAction[],
  ): Promise<{ text: string; error?: boolean }> {
    const { name, input } = call;
    try {
      if (!input) throw new AppError('validation_failed', 'Arguments are not valid JSON');
      if (isProposal(name)) {
        if (actions.length >= MAX_ACTIONS) throw new AppError('bad_request', 'Too many proposals');
        emit({ type: 'tool', name });
        const action = await this.propose(user, name, input);
        actions.push(action);
        emit({ type: 'action', action: actionDto(action) });
        return {
          text: 'Shown to the user as a proposal. It is NOT saved yet; the user decides with a button below your answer.',
        };
      }
      if (!isRead(name)) throw new AppError('bad_request', `Unknown tool ${name}`);
      const def = TOOL_DEFS[name].input as z.ZodObject;
      const args = def.parse({
        ...input,
        ...('workspace_id' in def.shape ? { workspace_id: chat.workspaceId } : {}),
      }) as { query?: string; page_id?: string; database_id?: string };
      emit({ type: 'tool', name, ...(name === 'search' ? { query: args.query } : {}) });
      const out = await (handlers[name] as (i: unknown) => Promise<string | object>)(args);
      const read = args.page_id ?? (name === 'query_database' ? args.database_id : undefined);
      if (read && !sources.has(read) && sources.size < 30) {
        const { page } = await this.perms.requirePage(user.id, read);
        const source = { id: page.id, title: page.title };
        sources.set(read, source);
        emit({ type: 'source', source });
      }
      return { text: typeof out === 'string' ? out : JSON.stringify(out) };
    } catch (e) {
      return { text: this.mcp.explain(e), error: true };
    }
  }

  /** Prüft Rechte schon beim Vorschlagen; beim Annehmen prüfen die Dienste noch einmal */
  private async propose(user: AuthUser, kind: ProposalKind, input: object): Promise<NewAction> {
    const base = { id: randomUUID(), kind, state: 'pending', pageId: null };
    if (kind === 'append_to_page') {
      const i = PROPOSALS.append_to_page.parse(input);
      const page = await this.markdown.requireWritable(user, i.page_id);
      return {
        ...base,
        title: page.title,
        targetId: page.id,
        targetTitle: null,
        markdown: i.markdown,
      };
    }
    const i = PROPOSALS.create_page.parse(input);
    const parent = i.parent_id
      ? (await this.perms.requireEditablePage(user.id, i.parent_id)).page
      : null;
    return {
      ...base,
      title: i.title,
      targetId: parent?.id ?? null,
      targetTitle: parent?.title ?? null,
      markdown: i.markdown,
    };
  }

  /** Verlauf fürs Modell: die letzten Nachrichten, davor die Seite, um die es geht */
  private async history(user: AuthUser, chat: AiChat): Promise<ModelMessage[]> {
    const rows = await this.prisma.client.aiMessage.findMany({
      where: { chatId: chat.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_HISTORY,
      include: withActions,
    });
    let chars = 0;
    const recent = rows.filter((m, i) => {
      chars += m.text.length;
      return i === 0 || chars <= MAX_HISTORY_CHARS;
    });
    recent.reverse();
    while (recent[0]?.role === 'assistant') recent.shift();

    const out: ModelMessage[] = [];
    const page = chat.pageId ? await this.context(user, chat.pageId) : null;
    if (page) out.push({ role: 'user', text: page });
    let facts = '';
    for (const m of recent) {
      if (m.role === 'assistant') {
        if (m.text) out.push({ role: 'assistant', text: m.text });
        facts = outcome(m);
      } else {
        out.push({ role: 'user', text: facts ? `${facts}\n\n${m.text}` : m.text });
        facts = '';
      }
    }
    return out;
  }

  private async context(user: AuthUser, pageId: string): Promise<string> {
    try {
      const p = await this.markdown.read(user, pageId);
      const cut = p.markdown.length > MAX_PAGE_CHARS;
      return quoted(
        'page',
        p.markdown.slice(0, MAX_PAGE_CHARS) + (cut ? '\n[cut, continue with get_page]' : ''),
        ` id="${p.id}" title=${JSON.stringify(p.title)}`,
      );
    } catch (e) {
      if (e instanceof AppError) return '(The page this chat is about can no longer be read.)';
      throw e;
    }
  }

  private async requireChat(user: AuthUser, id: string): Promise<AiChat> {
    const chat = await this.prisma.client.aiChat.findFirst({ where: { id, userId: user.id } });
    if (!chat) throw notFound('Chat');
    await this.perms.requireMember(user.id, chat.workspaceId);
    return chat;
  }

  private fail(e: unknown, emit: Emit): void {
    if (e instanceof ProviderError) {
      emit({ type: 'error', reason: e.reason, message: e.message });
      return;
    }
    this.logger.error(e instanceof Error ? e.stack : String(e));
    emit({ type: 'error', reason: 'other', message: 'Interner Fehler' });
  }
}

const noTools = (e: unknown) =>
  e instanceof ProviderError &&
  e.reason === 'other' &&
  /support.{0,40}(tool|function)|(tool|function).{0,60}(not supported|unsupported|support)/i.test(
    e.message,
  );

/** Was seit der letzten Antwort geschah: gelesene Seiten und Entscheidungen über Vorschläge */
function outcome(m: MessageRow): string {
  const sources = m.sources as unknown as AiSourceDto[];
  const lines = [
    ...sources.map((s) => `- you read page ${s.id} ${JSON.stringify(s.title)}`),
    ...m.actions.map((a) => {
      const what = `${a.kind} ${JSON.stringify(a.title)}`;
      if (a.state === 'done') return `- proposal ${what}: accepted and saved as page ${a.pageId}`;
      return `- proposal ${what}: ${a.state === 'rejected' ? 'declined' : 'not decided yet'}`;
    }),
  ];
  return lines.length ? quoted('jotion_status', lines.join('\n')) : '';
}

const chatDto = (c: AiChat): AiChatDto => ({
  id: c.id,
  title: c.title,
  mode: c.mode === 'quiz' ? 'quiz' : 'chat',
  updatedAt: c.updatedAt.toISOString(),
});
const messageDto = (m: MessageRow): AiMessageDto => ({
  id: m.id,
  role: m.role === 'user' ? 'user' : 'assistant',
  text: m.text,
  sources: m.sources as unknown as AiSourceDto[],
  actions: m.actions.map(actionDto),
  note: m.note as AiNote | null,
});
const actionDto = (a: NewAction): AiActionDto => ({
  id: a.id,
  kind: a.kind as AiActionDto['kind'],
  title: a.title,
  parentTitle: a.targetTitle,
  markdown: a.markdown,
  state: a.state as AiActionDto['state'],
  pageId: a.pageId,
});
