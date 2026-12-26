import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@jotion/db';
import { boardToPm } from '@jotion/editor/board';
import { markdownToPm } from '@jotion/editor/markdown';
import {
  appendBlocks,
  docToMarkdown,
  MarkdownEditError,
  replaceMarkdown,
  type MarkdownEditOptions,
} from '@jotion/editor/markdown-edit';
import { projectDoc, type PmNode } from '@jotion/editor/projection';
import type { PageMarkdownDto, PageSettings } from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import type * as Y from 'yjs';
import { CollabService } from '../collab/collab.service';
import { DocStore } from '../collab/doc-store';
import { AppError, forbidden } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

const WIKI_LINK = /\[\[([^[\]\n|]{1,300})(?:\|([^[\]\n]*))?\]\]/g;
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';

export const pageHref = (workspaceId: string, pageId: string) => `/w/${workspaceId}/p/${pageId}`;

/**
 * Seiteninhalte als Markdown lesen und ändern (REST und KI-Programme). Schreibt immer über den
 * Collab-Server auf dasselbe Dokument wie offene Editoren.
 */
@Injectable()
export class PageMarkdownService {
  private readonly pageUrl: RegExp;

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly collab: CollabService,
    private readonly store: DocStore,
    @Inject(SERVER_ENV) env: ServerEnv,
  ) {
    const origin = new URL(env.JOTION_PUBLIC_URL).origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    this.pageUrl = new RegExp(`^(?:${origin})?/w/${ID}/p/(${ID})/?$`, 'i');
  }

  async read(user: AuthUser, pageId: string): Promise<PageMarkdownDto & { synced: string[] }> {
    const { page } = await this.perms.requirePage(user.id, pageId);
    if (page.kind === 'DATABASE')
      throw new AppError('bad_request', 'Das ist eine Datenbank, keine Seite mit Text');
    const doc = await this.store.loadDoc(page.id);
    // Whiteboard: Zettel, Texte und Seitenkarten als Absätze (nur zum Lesen)
    if ((page.settings as PageSettings | null)?.board)
      appendBlocks(doc, boardToPm(doc), randomUUID);
    try {
      const { pageLink } = await this.links(user, page.workspaceId, doc);
      return {
        id: page.id,
        title: page.title,
        markdown: docToMarkdown(doc, { pageLink }),
        lastEditedAt: page.lastEditedAt.toISOString(),
        synced: projectDoc(doc)
          .blocks.filter((b) => b.type === 'syncedBlock' && typeof b.props.pageId === 'string')
          .map((b) => b.props.pageId as string),
      };
    } finally {
      doc.destroy();
    }
  }

  /** images: false lässt Bilder weg (Texte der KI sollen keine fremden Adressen abrufen) */
  async append(
    user: AuthUser,
    pageId: string,
    markdown: string,
    { images = true }: { images?: boolean } = {},
  ): Promise<void> {
    const page = await this.requireWritable(user, pageId);
    const nodes = (await this.parser(user, page.workspaceId, markdown, images))(markdown);
    if (!nodes.length) throw new AppError('validation_failed', 'Kein Inhalt');
    await this.collab.edit(page.id, user.id, (doc) => appendBlocks(doc, nodes, randomUUID));
  }

  /** Ersetzt einen Text, der genau einmal im Markdown der Seite vorkommt. */
  async replace(user: AuthUser, pageId: string, oldText: string, newText: string): Promise<void> {
    const page = await this.requireWritable(user, pageId);
    const parse = await this.parser(user, page.workspaceId, newText);
    const current = await this.store.loadDoc(page.id);
    const { pageLink } = await this.links(user, page.workspaceId, current);
    current.destroy();
    const o: MarkdownEditOptions = { newId: randomUUID, parse, pageLink };
    try {
      await this.collab.edit(page.id, user.id, (doc) => replaceMarkdown(doc, oldText, newText, o));
    } catch (e) {
      if (e instanceof MarkdownEditError)
        throw new AppError(e.reason === 'ambiguous' ? 'conflict' : 'validation_failed', e.message, {
          reason: e.reason,
        });
      throw e;
    }
  }

  /** Bearbeiten-Recht, nicht im Papierkorb, nicht gesperrt, mit Textinhalt */
  async requireWritable(user: AuthUser, pageId: string) {
    const { page } = await this.perms.requireEditablePage(user.id, pageId);
    if (page.kind === 'DATABASE')
      throw new AppError('bad_request', 'Das ist eine Datenbank, keine Seite mit Text');
    if ((page.settings as PageSettings | null)?.board)
      throw new AppError('bad_request', 'Das ist ein Whiteboard, keine Seite mit Text');
    if ((page.settings as PageSettings | null)?.locked) throw forbidden('Seite ist gesperrt');
    return page;
  }

  /** Titel verlinkter Seiten; nur solche, die der Nutzer sehen darf */
  private async links(
    user: AuthUser,
    workspaceId: string,
    doc: Y.Doc,
  ): Promise<Required<Pick<MarkdownEditOptions, 'pageLink'>>> {
    const ids = [
      ...new Set(
        projectDoc(doc)
          .references.filter((r) => r.targetType === 'page')
          .map((r) => r.targetId),
      ),
    ];
    const pages = ids.length
      ? await this.prisma.client.$queryRaw<{ id: string; title: string }[]>`
          SELECT p.id::text, p.title FROM pages p
           WHERE p.id = ANY(${ids}::uuid[]) AND p.workspace_id = ${workspaceId}::uuid
             AND p.deleted_at IS NULL AND p.kind <> 'SYNCED_BLOCK'
             AND ${PermissionService.visibleSql(user.id)}`
      : [];
    const titles = new Map(pages.map((p) => [p.id, p.title]));
    return {
      pageLink: (id) => {
        const title = titles.get(id.toLowerCase());
        if (title === undefined) return null;
        return {
          title: (title || 'Ohne Titel').replace(/([\\[\]])/g, '\\$1'),
          href: pageHref(workspaceId, id.toLowerCase()),
        };
      },
    };
  }

  /**
   * Markdown in Blöcke. Links auf Jotion-Seiten und [[Seitentitel]] werden zu Seiten-Erwähnungen,
   * damit sie als Rückverweise zählen. Unbekannte oder mehrdeutige Titel bleiben Text.
   */
  async parser(
    user: AuthUser,
    workspaceId: string,
    markdown: string,
    images = true,
  ): Promise<(md: string) => PmNode[]> {
    const wanted = [
      ...new Set([...markdown.matchAll(WIKI_LINK)].map((m) => m[1]!.trim().toLowerCase())),
    ].slice(0, 200);
    const ids = new Map<string, string>();
    if (wanted.length) {
      const rows = await this.prisma.client.$queryRaw<{ key: string; id: string }[]>`
        SELECT lower(p.title) AS key, min(p.id::text) AS id FROM pages p
         WHERE p.workspace_id = ${workspaceId}::uuid AND lower(p.title) IN (${Prisma.join(wanted)})
           AND p.deleted_at IS NULL AND p.kind IN ('PAGE', 'DATABASE', 'DATABASE_ROW')
           AND ${PermissionService.visibleSql(user.id)}
         GROUP BY lower(p.title) HAVING count(*) = 1`;
      for (const r of rows) ids.set(r.key, r.id);
    }
    const options = images ? {} : { resolveImage: () => null };
    return (md) => markdownToPm(md, options).content.map((n) => this.linkPages(n, ids));
  }

  private linkPages(node: PmNode, titles: Map<string, string>): PmNode {
    if (!node.content || node.type === 'codeBlock') return node;
    const mention = (targetId: string): PmNode => ({
      type: 'mention',
      attrs: { kind: 'page', targetId: targetId.toLowerCase() },
    });
    const content: PmNode[] = [];
    let lastHref: string | null = null;
    for (const c of node.content) {
      if (c.type !== 'text') {
        lastHref = null;
        content.push(this.linkPages(c, titles));
        continue;
      }
      const link = c.marks?.find((m) => m.type === 'link');
      const href = link ? String(link.attrs?.href) : null;
      const target = href ? this.pageUrl.exec(href)?.[1] : null;
      if (target) {
        // Ein Link aus mehreren Textstücken (teils fett) ergibt eine Erwähnung
        if (href !== lastHref) content.push(mention(target));
        lastHref = href;
        continue;
      }
      lastHref = null;
      if (link || c.marks?.some((m) => m.type === 'code')) {
        content.push(c);
        continue;
      }
      let at = 0;
      const text = c.text ?? '';
      const push = (t: string) => t && content.push({ ...c, text: t });
      for (const m of text.matchAll(WIKI_LINK)) {
        const id = titles.get(m[1]!.trim().toLowerCase());
        if (!id) continue;
        push(text.slice(at, m.index));
        content.push(mention(id));
        at = m.index + m[0].length;
      }
      push(text.slice(at));
    }
    return { ...node, content };
  }
}
