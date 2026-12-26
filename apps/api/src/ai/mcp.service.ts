import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createMcpHandler, McpServer, type McpHttpHandler } from '@modelcontextprotocol/server';
import { API_VERSION } from '../version';
import type { ServerEnv } from '@jotion/shared/env';
import { ZodError } from 'zod';
import { AuthService } from '../auth/auth.service';
import { AppError } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { SearchService } from '../content/search.service';
import { DatabasesService } from '../databases/databases.service';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { PermissionService } from '../permissions/permission.service';
import { INSTRUCTIONS, registerTools, type ToolHandlers } from './mcp.tools';
import { MemoryService } from './memory.service';
import { NamedDatabaseService } from './named-database.service';
import { pageHref, PageMarkdownService } from './page-markdown.service';

/** Länge eines Leseabschnitts; längere Seiten liest das Programm mit offset weiter */
const PAGE_CHARS = 60_000;
const TREE_MAX = 500;

/**
 * MCP-Server (Model Context Protocol, Streamable HTTP, zustandslos): Werkzeuge für KI-Programme auf
 * denselben Diensten wie die Oberfläche. Das SDK übernimmt Protokoll und Versionsaushandlung (alte
 * und neue Fassungen), angemeldet hat vorher der AuthGuard.
 */
@Injectable()
export class McpService implements OnModuleDestroy {
  private readonly logger = new Logger('MCP');
  private readonly origin: string;
  private readonly handler: McpHttpHandler;

  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly pages: PagesService,
    private readonly searches: SearchService,
    private readonly databases: DatabasesService,
    private readonly named: NamedDatabaseService,
    private readonly markdown: PageMarkdownService,
    private readonly memory: MemoryService,
    @Inject(SERVER_ENV) env: ServerEnv,
  ) {
    this.origin = new URL(env.JOTION_PUBLIC_URL).origin;
    this.handler = createMcpHandler(
      ({ authInfo }) => {
        const user = authInfo?.extra?.user as AuthUser | undefined;
        if (!user?.tokenScope) throw new Error('MCP ohne Anmeldung');
        const server = new McpServer(
          { name: 'jotion', title: 'Jotion', version: API_VERSION, websiteUrl: this.origin },
          { instructions: INSTRUCTIONS },
        );
        registerTools(server, this.tools(user), user.tokenScope === 'write', (e) =>
          this.explain(e),
        );
        return server;
      },
      {
        // Nichts wird gestreamt: jede Anfrage bekommt genau eine Antwort
        responseMode: 'json',
        maxSubscriptions: 0,
        onerror: (e) => this.logger.debug(e.message),
        logger: { warn: (m) => this.logger.debug(m) },
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.handler.close();
  }

  handle(user: AuthUser, request: Request, body: unknown): Promise<Response> {
    return this.handler.fetch(request, {
      authInfo: {
        token: '',
        clientId: user.sessionId,
        scopes: [user.tokenScope ?? 'read'],
        extra: { user },
      },
      parsedBody: body,
    });
  }

  /** Verständliche Meldung für das Modell; Unerwartetes nur ins Protokoll */
  explain(e: unknown): string {
    if (e instanceof AppError) return e.message;
    if (e instanceof ZodError)
      return `Eingabe ungültig: ${e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`;
    const message = e instanceof Error ? e.message : String(e);
    if (message.includes('own subtree') || message.includes('own parent'))
      return 'Eine Seite kann nicht in sich selbst verschoben werden';
    this.logger.error(e instanceof Error ? e.stack : message);
    return 'Interner Fehler';
  }

  private url(workspaceId: string, pageId: string): string {
    return `${this.origin}${pageHref(workspaceId, pageId)}`;
  }

  private async workspaces(user: AuthUser) {
    const { workspaces } = await this.auth.me(user);
    return workspaces.filter((w) => (w.role as string) !== 'GUEST');
  }

  private async defaultWorkspace(user: AuthUser, wanted?: string): Promise<string> {
    if (wanted) return wanted;
    const first = (await this.workspaces(user))[0];
    if (!first) throw new AppError('not_found', 'Kein Workspace vorhanden');
    return first.id;
  }

  /** Werkzeuge mit den Rechten der Person; auch der Assistent in der Oberfläche nutzt sie */
  tools(user: AuthUser): ToolHandlers {
    return {
      list_workspaces: async () =>
        (await this.workspaces(user)).map((w, i) => ({
          id: w.id,
          name: w.name,
          role: w.role,
          ...(i === 0 ? { default: true } : {}),
        })),

      search: async (i) => {
        const all = i.workspace_id
          ? [i.workspace_id]
          : (await this.workspaces(user)).map((w) => w.id);
        const hits = await Promise.all(
          all.map(async (ws) =>
            (
              await this.searches.search(user, ws, {
                q: i.query,
                scope: 'all',
                titleOnly: false,
                sort: 'relevance',
                limit: i.limit,
                ...(i.under_page_id ? { parentId: i.under_page_id } : {}),
              })
            ).map((h) => ({
              id: h.id,
              title: h.title,
              path: h.path,
              snippet: h.snippet,
              last_edited: h.lastEditedAt,
              url: this.url(ws, h.id),
            })),
          ),
        );
        // Je Workspace nach Relevanz sortiert: abwechselnd mischen
        const mixed = Array.from({ length: i.limit }, (_, n) => hits.flatMap((h) => h[n] ?? []))
          .flat()
          .slice(0, i.limit);
        return mixed.length ? mixed : 'No results';
      },

      get_page: (i) => this.readPage(user, i.page_id, i.offset),
      list_pages: (i) => this.tree(user, i),

      create_page: async (i) => {
        let workspaceId: string;
        if (i.parent_id) {
          const { page } = await this.perms.requirePage(user.id, i.parent_id);
          workspaceId = page.workspaceId;
        } else workspaceId = await this.defaultWorkspace(user, i.workspace_id);
        const page = await this.pages.create(user, workspaceId, {
          title: i.title,
          parentId: i.parent_id,
          scope: i.team ? 'TEAM' : 'PRIVATE',
          insertBlock: true,
          ...(i.icon ? { icon: { type: 'emoji', value: i.icon } } : {}),
        });
        if (i.markdown?.trim()) await this.markdown.append(user, page.id, i.markdown);
        return { id: page.id, title: page.title, url: this.url(workspaceId, page.id) };
      },

      append_to_page: async (i) => {
        await this.markdown.append(user, i.page_id, i.markdown);
        return 'Appended';
      },

      replace_in_page: async (i) => {
        await this.markdown.replace(user, i.page_id, i.old_text, i.new_text);
        return 'Replaced';
      },

      update_page: async (i) => {
        let { page } = await this.perms.requireEditablePage(user.id, i.page_id);
        if (i.parent_id !== undefined && i.parent_id !== page.parentId)
          await this.pages.move(user, page.id, { parentId: i.parent_id });
        if (i.title !== undefined || i.icon !== undefined)
          await this.pages.update(user, page.id, {
            ...(i.title !== undefined ? { title: i.title } : {}),
            ...(i.icon ? { icon: { type: 'emoji', value: i.icon } } : {}),
          });
        ({ page } = await this.perms.requirePage(user.id, page.id));
        return {
          id: page.id,
          title: page.title,
          parent_id: page.parentId,
          url: this.url(page.workspaceId, page.id),
        };
      },

      trash_page: async (i) => {
        await this.pages.trash(user, i.page_id);
        return 'Moved to trash. The user can restore it there.';
      },

      list_databases: async (i) => {
        const ws = await this.defaultWorkspace(user, i.workspace_id);
        return (await this.databases.search(user, ws, i.query)).map((d) => ({
          id: d.id,
          title: d.title,
          path: d.path,
          url: this.url(ws, d.id),
        }));
      },

      get_database_schema: (i) => this.named.schema(user, i.database_id),

      query_database: (i) =>
        this.named.query(user, i.database_id, {
          filters: i.filters,
          match: i.match,
          sorts: i.sorts,
          search: i.search,
          viewId: i.view_id,
          limit: i.limit,
          cursor: i.cursor,
        }),

      create_database_row: async (i) => {
        const row = await this.named.createRow(user, i.database_id, i.title, i.properties ?? {});
        if (i.markdown?.trim()) await this.markdown.append(user, row.id, i.markdown);
        return row;
      },

      update_database_row: (i) =>
        this.named.updateRow(user, i.database_id, i.row_id, i.title, i.properties ?? {}),

      recall: async (i) => {
        const r = await this.memory.recall(user, {
          query: i.query,
          topic: i.topic,
          workspaceId: i.workspace_id,
        });
        if (!r.pageId) return 'Nothing remembered yet.';
        return {
          memory_page_id: r.pageId,
          about: r.about,
          topics: r.topics,
          entries: r.entries.map((e) => ({
            entry_id: e.id,
            topic: e.topic,
            ...(e.date ? { date: e.date } : {}),
            text: e.text,
          })),
          ...(r.entries.length < r.total
            ? { note: `${r.entries.length} of ${r.total} entries shown` }
            : {}),
        };
      },

      remember: async (i) => {
        const ws =
          i.workspace_id ??
          (await this.memory.find(user))?.workspaceId ??
          (await this.defaultWorkspace(user));
        const r = await this.memory.remember(user, {
          text: i.text,
          topic: i.topic,
          workspaceId: ws,
        });
        return {
          status: r.created ? 'remembered' : 'already known',
          entry_id: r.entry.id,
          topic: r.entry.topic,
          url: this.url(ws, r.entry.topicId),
        };
      },

      forget: async (i) => {
        if (!i.entry_id && !i.text?.trim())
          throw new AppError('validation_failed', 'entry_id oder text angeben');
        const e = await this.memory.forget(user, {
          entryId: i.entry_id,
          text: i.text,
          workspaceId: i.workspace_id,
        });
        return `Forgotten (${e.topic}): ${e.text}`;
      },
    };
  }

  private async readPage(user: AuthUser, pageId: string, offset: number): Promise<string | object> {
    const { page, level } = await this.perms.requirePage(user.id, pageId);
    if (page.kind === 'DATABASE')
      return {
        note: 'This page is a database. Use query_database to read its rows.',
        ...(await this.named.schema(user, page.id)),
      };
    const [content, path, children, backlinks] = await Promise.all([
      this.markdown.read(user, page.id),
      this.pages.breadcrumbs(user.id, page.id),
      this.pages.children(user, page.id),
      this.pages.backlinks(user, page.id),
    ]);
    const { markdown } = content;
    const part = markdown.slice(offset, offset + PAGE_CHARS);
    const end = offset + part.length;
    const link = (p: { id: string; title: string }) => ({ id: p.id, title: p.title });
    const meta = {
      id: page.id,
      title: page.title,
      url: this.url(page.workspaceId, page.id),
      path: path.map(link),
      access: level,
      last_edited: content.lastEditedAt,
      ...(page.kind === 'DATABASE_ROW' && page.databaseId
        ? {
            database_id: page.databaseId,
            properties: await this.named.rowProperties(user, page.databaseId, page.id),
          }
        : {}),
      ...(children.length ? { subpages: children.map(link) } : {}),
      ...(backlinks.length ? { backlinks: backlinks.map(link) } : {}),
      // Eigene Seiten hinter synchronisierten Blöcken: einzeln mit get_page lesbar
      ...(content.synced.length ? { synced_block_pages: content.synced } : {}),
      ...(end < markdown.length
        ? { truncated: `continue with offset ${end} (total ${markdown.length})` }
        : {}),
    };
    return `${JSON.stringify(meta, null, 1)}\n\n--- content (Markdown) ---\n${part}`;
  }

  /** Seitenbaum als eingerückte Liste, nur sichtbare Seiten und Datenbanken */
  private async tree(
    user: AuthUser,
    i: { workspace_id?: string; parent_id?: string; depth: number },
  ): Promise<string> {
    const parent = i.parent_id ? (await this.perms.requirePage(user.id, i.parent_id)).page : null;
    const workspaceId = parent?.workspaceId ?? (await this.defaultWorkspace(user, i.workspace_id));
    if (!parent) await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.$queryRaw<
      { id: string; parentId: string | null; title: string; kind: string; scope: string }[]
    >`
      SELECT p.id::text, p.parent_id::text AS "parentId", p.title, p.kind::text AS kind, p.scope::text AS scope
        FROM pages p
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.deleted_at IS NULL AND p.archived_at IS NULL
         AND p.kind IN ('PAGE', 'DATABASE')
         AND (${parent?.id ?? null}::uuid IS NULL
              OR p.path <@ (SELECT path FROM pages WHERE id = ${parent?.id ?? null}::uuid))
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.scope, p.position, p.id`;
    const known = new Set(rows.map((r) => r.id));
    const byParent = new Map<string | null, typeof rows>();
    for (const r of rows) {
      if (r.id === parent?.id) continue;
      // Elternseite nicht sichtbar oder eine Datenbankzeile: wie eine oberste Seite zeigen
      const key = r.parentId && known.has(r.parentId) ? r.parentId : (parent?.id ?? null);
      byParent.set(key, [...(byParent.get(key) ?? []), r]);
    }
    const lines: string[] = [];
    let hidden = 0;
    const visit = (key: string | null, level: number) => {
      for (const r of byParent.get(key) ?? []) {
        if (lines.length >= TREE_MAX) {
          hidden++;
          continue;
        }
        const kids = byParent.get(r.id)?.length ?? 0;
        const tags = [
          ...(r.kind === 'DATABASE' ? ['database'] : []),
          ...(level === 0 && !parent ? [r.scope.toLowerCase()] : []),
          ...(kids && level + 1 >= i.depth ? [`${kids} subpages`] : []),
        ];
        lines.push(
          `${'  '.repeat(level)}- ${r.title || 'Untitled'} (${r.id})${tags.length ? ` [${tags.join(', ')}]` : ''}`,
        );
        if (level + 1 < i.depth) visit(r.id, level + 1);
      }
    };
    visit(parent?.id ?? null, 0);
    if (hidden) lines.push(`… ${hidden} more, narrow it down with parent_id`);
    return lines.join('\n') || 'No pages';
  }
}
