import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { pmBlocksToMarkdown } from '@jotion/editor/markdown';
import { appendBlocks, docToMarkdown } from '@jotion/editor/markdown-edit';
import { docToJson, type PmNode } from '@jotion/editor/projection';
import { DOC_FRAGMENT } from '@jotion/editor';
import type { AiMemoryDto } from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import * as Y from 'yjs';
import { CollabService } from '../collab/collab.service';
import { DocStore } from '../collab/doc-store';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { PermissionService } from '../permissions/permission.service';
import { PageMarkdownService } from './page-markdown.service';

export interface MemoryEntry {
  id: string;
  topic: string;
  topicId: string;
  /** Tag, an dem es gemerkt wurde (fehlt bei von Hand geschriebenen Einträgen) */
  date: string | null;
  text: string;
}

const TEXT = {
  de: {
    title: 'KI-Gedächtnis',
    topic: 'Allgemein',
    intro:
      'Hier merken sich verbundene KI-Programme Dinge über dich und deine Projekte, je Thema auf einer Unterseite. Du kannst alles lesen, ändern und löschen. Was du auf diese Seite schreibst, lesen sie jedes Mal mit.',
  },
  en: {
    title: 'AI memory',
    topic: 'General',
    intro:
      'Connected AI apps keep notes about you and your projects here, one subpage per topic. You can read, edit and delete everything. Whatever you write on this page is read every time.',
  },
};

/** Alles auf einmal liefern, solange es so viele Zeichen nicht übersteigt */
const RECALL_CHARS = 20_000;
const RECALL_MAX = 50;

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const norm = (s: string) => fold(s).replace(/\\/g, '').replace(/\s+/g, ' ').trim();

/** Einträge einer Themenseite: Listenpunkte und Absätze, auch von Hand geschriebene */
export function memoryEntries(doc: Y.Doc): Pick<MemoryEntry, 'id' | 'date' | 'text'>[] {
  const out: Pick<MemoryEntry, 'id' | 'date' | 'text'>[] = [];
  const add = (n: PmNode, content: PmNode[]) => {
    const md = pmBlocksToMarkdown(content);
    const id = n.attrs?.id;
    if (!md || typeof id !== 'string') return;
    const m = /^(\d{4}-\d{2}-\d{2}): ([\s\S]*)$/.exec(md);
    out.push({ id, date: m?.[1] ?? null, text: m?.[2] ?? md });
  };
  for (const n of (docToJson(doc).content ?? []) as PmNode[]) {
    if (n.type === 'heading' || n.type === 'subpage') continue;
    if (/List$/.test(n.type)) for (const item of n.content ?? []) add(item, item.content ?? []);
    else add(n, [n]);
  }
  return out;
}

/** Block mit dieser ID entfernen, samt Liste, wenn sie dadurch leer wird */
function removeBlock(parent: Y.XmlFragment | Y.XmlElement, id: string): boolean {
  const children = parent.toArray();
  for (let i = 0; i < children.length; i++) {
    const c = children[i];
    if (!(c instanceof Y.XmlElement)) continue;
    if (c.getAttribute('id') === id) {
      parent.delete(i, 1);
      return true;
    }
    if (removeBlock(c, id)) {
      if (/List$/.test(c.nodeName) && c.length === 0) parent.delete(i, 1);
      return true;
    }
  }
  return false;
}

/**
 * Gedächtnis für KI-Programme als normale Seiten: private Seite "KI-Gedächtnis" mit einer
 * Unterseite je Thema und einem Stichpunkt je Eintrag. Alles bleibt für den Nutzer lesbar und
 * änderbar; Rechte, Suche, Verlauf und Sicherung gelten wie für jede Seite.
 */
@Injectable()
export class MemoryService {
  /** Anlegen je Nutzer nacheinander, damit gleichzeitige Aufrufe keine doppelten Seiten erzeugen */
  private readonly queue = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly pages: PagesService,
    private readonly markdown: PageMarkdownService,
    private readonly collab: CollabService,
    private readonly store: DocStore,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  /** Seite "KI-Gedächtnis" des Nutzers, ohne Angabe die älteste aus allen Workspaces */
  async find(
    user: AuthUser,
    workspaceId?: string,
  ): Promise<{ id: string; workspaceId: string } | null> {
    const rows = await this.prisma.client.$queryRaw<{ id: string; workspaceId: string }[]>`
      SELECT p.id::text, p.workspace_id::text AS "workspaceId" FROM pages p
        JOIN workspace_members m ON m.workspace_id = p.workspace_id AND m.user_id = ${user.id}::uuid
        JOIN workspaces w ON w.id = p.workspace_id AND w.deleted_at IS NULL
       WHERE p.owner_id = ${user.id}::uuid AND p.settings->>'aiMemory' = 'true'
         AND p.kind = 'PAGE' AND p.deleted_at IS NULL AND m.role <> 'GUEST'
         AND (${workspaceId ?? null}::uuid IS NULL OR p.workspace_id = ${workspaceId ?? null}::uuid)
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.created_at LIMIT 1`;
    return rows[0] ?? null;
  }

  ensure(user: AuthUser, workspaceId: string) {
    return this.serial(user.id, () => this.ensureRoot(user, workspaceId));
  }

  private async ensureRoot(user: AuthUser, workspaceId: string) {
    await this.perms.requireMember(user.id, workspaceId);
    const found = await this.find(user, workspaceId);
    if (found) return found;
    const t = this.text(user);
    const page = await this.pages.create(user, workspaceId, {
      title: t.title,
      icon: { type: 'emoji', value: '🧠' },
      scope: 'PRIVATE',
      insertBlock: true,
    });
    await this.prisma.client.page.update({
      where: { id: page.id },
      data: { settings: { ...page.settings, aiMemory: true } },
    });
    await this.markdown.append(user, page.id, t.intro);
    return { id: page.id, workspaceId };
  }

  async overview(user: AuthUser, workspaceId: string): Promise<AiMemoryDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const root = await this.find(user, workspaceId);
    if (!root) return { pageId: null, topics: [], oauth: this.env.JOTION_MCP_OAUTH };
    const topics = await this.topics(user, root.id);
    return {
      pageId: root.id,
      oauth: this.env.JOTION_MCP_OAUTH,
      topics: topics.map((t) => ({
        id: t.id,
        title: t.title,
        entries: t.entries.length,
        lastEditedAt: t.lastEditedAt,
      })),
    };
  }

  async remember(
    user: AuthUser,
    input: { text: string; topic?: string; workspaceId: string },
  ): Promise<{ entry: MemoryEntry; created: boolean }> {
    const title = (input.topic ?? this.text(user).topic).replace(/\s+/g, ' ').trim();
    const topicId = await this.serial(user.id, async () => {
      const root = await this.ensureRoot(user, input.workspaceId);
      const existing = (await this.pages.children(user, root.id)).find(
        (c) => norm(c.title) === norm(title),
      );
      if (existing) return existing.id;
      return (
        await this.pages.create(user, root.workspaceId, {
          title,
          parentId: root.id,
          insertBlock: true,
        })
      ).id;
    });
    const page = await this.markdown.requireWritable(user, topicId);
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: this.env.JOTION_TIMEZONE }).format(
      new Date(),
    );
    const text = input.text.replace(/\r\n?/g, '\n').trim();
    // Mehrzeiliges bleibt ein Eintrag: Folgezeilen unter den Stichpunkt einrücken
    const md = `- ${date}: ${text.replace(/\n+/g, '\n  ')}`;
    const nodes = (await this.markdown.parser(user, page.workspaceId, md))(md);
    const id = randomUUID();
    const item = nodes[0]?.content?.[0];
    if (nodes.length !== 1 || nodes[0]?.type !== 'bulletList' || !item)
      throw new AppError('validation_failed', 'Bitte einen einzelnen kurzen Text merken');
    item.attrs = { ...item.attrs, id };
    const wanted = norm(pmBlocksToMarkdown(item.content ?? []).replace(/^\d{4}-\d{2}-\d{2}: /, ''));
    return this.collab.edit(page.id, user.id, (doc) => {
      const known = memoryEntries(doc).find((e) => norm(e.text) === wanted);
      if (!known) appendBlocks(doc, nodes, randomUUID);
      const entry = known ?? memoryEntries(doc).find((e) => e.id === id)!;
      return { entry: { ...entry, topic: page.title, topicId }, created: !known };
    });
  }

  /** Einträge zu einer Suche oder alles (bei viel Inhalt die neuesten). */
  async recall(
    user: AuthUser,
    input: { query?: string; topic?: string; workspaceId?: string },
  ): Promise<{
    pageId: string | null;
    /** Text auf der Seite "KI-Gedächtnis" selbst */
    about: string;
    topics: { title: string; entries: number }[];
    entries: MemoryEntry[];
    total: number;
  }> {
    const root = await this.find(user, input.workspaceId);
    if (!root) return { pageId: null, about: '', topics: [], entries: [], total: 0 };
    const topics = await this.topics(user, root.id);
    const doc = await this.store.loadDoc(root.id);
    const about = docToMarkdown(doc);
    doc.destroy();
    let entries: MemoryEntry[] = topics
      .filter((t) => !input.topic || norm(t.title) === norm(input.topic))
      .flatMap((t) => t.entries);
    const total = entries.length;
    const terms = [...new Set(norm(input.query ?? '').split(/[^\p{L}\p{N}]+/u))].filter(
      (t) => t.length > 1,
    );
    const newest = (a: MemoryEntry, b: MemoryEntry) => (b.date ?? '').localeCompare(a.date ?? '');
    if (terms.length) {
      const score = (e: MemoryEntry) => {
        const hay = norm(`${e.topic} ${e.text}`);
        // Auch andere Wortendungen finden ("Geburtstage" und "Geburtstag")
        return terms.reduce(
          (sum, t) =>
            sum + (hay.includes(t) ? 1 : t.length > 5 && hay.includes(t.slice(0, -2)) ? 0.5 : 0),
          0,
        );
      };
      entries = entries
        .map((e) => ({ e, s: score(e) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || newest(a.e, b.e))
        .slice(0, RECALL_MAX)
        .map((x) => x.e);
    } else if (entries.reduce((n, e) => n + e.text.length, 0) > RECALL_CHARS) {
      entries = [...entries].sort(newest).slice(0, RECALL_MAX);
    }
    return {
      pageId: root.id,
      about,
      topics: topics.map((t) => ({ title: t.title, entries: t.entries.length })),
      entries,
      total,
    };
  }

  /** Entfernt einen Eintrag; der Stand davor bleibt in der Seitenhistorie. */
  async forget(
    user: AuthUser,
    input: { entryId?: string; text?: string; workspaceId?: string },
  ): Promise<MemoryEntry> {
    const root = await this.find(user, input.workspaceId);
    const all = root ? (await this.topics(user, root.id)).flatMap((t) => t.entries) : [];
    const wanted = norm(input.text ?? '');
    const hits = all.filter((e) =>
      input.entryId ? e.id === input.entryId : wanted && norm(e.text).includes(wanted),
    );
    if (!hits.length) throw notFound('Eintrag');
    if (hits.length > 1)
      throw new AppError(
        'conflict',
        `Mehrere Einträge passen, bitte entry_id angeben: ${hits
          .slice(0, 10)
          .map((e) => `${e.id} (${e.text.slice(0, 80)})`)
          .join('; ')}`,
      );
    const entry = hits[0]!;
    await this.markdown.requireWritable(user, entry.topicId);
    const removed = await this.collab.edit(
      entry.topicId,
      user.id,
      (doc) => removeBlock(doc.getXmlFragment(DOC_FRAGMENT), entry.id),
      { forceSnapshot: true },
    );
    if (!removed) throw notFound('Eintrag');
    return entry;
  }

  private async topics(user: AuthUser, rootId: string) {
    const children = await this.pages.children(user, rootId);
    const out: { id: string; title: string; lastEditedAt: string; entries: MemoryEntry[] }[] = [];
    for (const c of children) {
      const doc = await this.store.loadDoc(c.id);
      out.push({
        id: c.id,
        title: c.title,
        lastEditedAt: c.lastEditedAt ?? '',
        entries: memoryEntries(doc).map((e) => ({ ...e, topic: c.title, topicId: c.id })),
      });
      doc.destroy();
    }
    return out;
  }

  private text(user: AuthUser) {
    return TEXT[(user.locale ?? this.env.JOTION_DEFAULT_LOCALE) === 'en' ? 'en' : 'de'];
  }

  private async serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const run = (this.queue.get(key) ?? Promise.resolve()).then(fn, fn);
    this.queue.set(key, run);
    try {
      return await run;
    } finally {
      if (this.queue.get(key) === run) this.queue.delete(key);
    }
  }
}
