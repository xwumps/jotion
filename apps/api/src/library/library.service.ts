import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type LibraryHighlight, type LibraryItem } from '@jotion/db';
import type { PmNode } from '@jotion/editor/projection';
import { dayInZone } from '@jotion/query';
import {
  articleText,
  createLibraryHighlightSchema,
  createLibraryItemSchema,
  createPageSchema,
  hasLibraryTotal,
  libraryGoalSchema,
  MAX_LIBRARY_HIGHLIGHTS,
  MAX_LIBRARY_ITEMS,
  readingMinutes,
  updateLibraryItemSchema,
  type ArticleBlock,
  type LibraryDto,
  type LibraryHighlightDto,
  type LibraryItemDetailDto,
  type LibraryItemDto,
  type LibraryKind,
  type LibrarySavedDto,
  type LibraryStatus,
  type LibrarySummaryDto,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { CollabService } from '../collab/collab.service';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { SERVER_ENV } from '../config/config.module';
import { LinkPreviewService } from '../content/link-preview.service';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { PermissionService } from '../permissions/permission.service';
import { cleanText, extractArticle, type Article } from './article';

const PAGE_ICONS: Record<LibraryKind, string> = {
  link: '🔖',
  book: '📖',
  movie: '🎬',
  series: '📺',
  podcast: '🎙️',
};
/** Reine Zählparameter: dieselbe Seite soll nicht mehrfach in der Bibliothek liegen */
const TRACKING = /^(utm_\w+|fbclid|gclid|mc_cid|mc_eid|igshid)$/i;

const withCounts = {
  article: { select: { words: true } },
  _count: { select: { highlights: true } },
} satisfies Prisma.LibraryItemInclude;
type Row = Prisma.LibraryItemGetPayload<{ include: typeof withCounts }>;
type Patch = Partial<Pick<LibraryItem, 'status' | 'progress' | 'total' | 'finishedOn' | 'kind'>>;

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** Einträge gehören immer genau einem Nutzer; andere sehen sie nie, auch keine Owner. */
@Injectable()
export class LibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly previews: LinkPreviewService,
    private readonly pages: PagesService,
    private readonly collab: CollabService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async list(user: AuthUser, workspaceId: string): Promise<LibraryDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const where = { userId: user.id, workspaceId };
    const [rows, goals] = await Promise.all([
      this.prisma.client.libraryItem.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: withCounts,
      }),
      this.prisma.client.libraryGoal.findMany({ where, select: { year: true, target: true } }),
    ]);
    return { items: await this.toDtos(user, rows), goals };
  }

  async summary(user: AuthUser, workspaceId: string): Promise<LibrarySummaryDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const groups = await this.prisma.client.libraryItem.groupBy({
      by: ['status'],
      where: { userId: user.id, workspaceId },
      _count: true,
    });
    const count = (s: LibraryStatus) => groups.find((g) => g.status === s)?._count ?? 0;
    return { active: count('active'), later: count('later'), done: count('done') };
  }

  async highlights(user: AuthUser, workspaceId: string): Promise<LibraryHighlightDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.libraryHighlight.findMany({
      where: { item: { userId: user.id, workspaceId } },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });
    return rows.map(highlightDto);
  }

  async create(user: AuthUser, workspaceId: string, body: unknown): Promise<LibrarySavedDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const input = parse(createLibraryItemSchema, body);
    const owner = { userId: user.id, workspaceId };
    const status = input.status ?? 'later';

    if (input.kind !== 'link') {
      await this.requireSpace(owner);
      const { finishedOn, ...rest } = input;
      const total = hasLibraryTotal(input.kind) ? (input.total ?? null) : null;
      const row = await this.prisma.client.libraryItem.create({
        data: {
          ...owner,
          ...rest,
          total,
          ...this.follow(
            { status: 'later', progress: 0, total, kind: input.kind },
            { status },
            finishedOn,
          ),
          status,
        },
        include: withCounts,
      });
      return { ...(await this.toDto(user, row)), existing: false };
    }

    const url = normalizeUrl(input.url);
    const find = async (): Promise<LibrarySavedDto | null> => {
      const row = await this.prisma.client.libraryItem.findFirst({
        where: { ...owner, url },
        include: withCounts,
      });
      return row && { ...(await this.toDto(user, row)), existing: true };
    };
    const known = await find();
    if (known) return known;
    await this.requireSpace(owner);
    const { data, article } = await this.load(user, url);
    try {
      const row = await this.prisma.client.libraryItem.create({
        data: {
          ...owner,
          ...data,
          kind: 'link',
          url,
          tags: input.tags ?? [],
          ...this.follow({ status: 'later', progress: 0, total: null, kind: 'link' }, { status }),
          status,
          ...(article ? { article: { create: articleData(article) } } : {}),
        },
        include: withCounts,
      });
      return { ...(await this.toDto(user, row)), existing: false };
    } catch (e) {
      // Zweimal schnell hintereinander gespeichert
      const other =
        e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
          ? await find()
          : null;
      if (other) return other;
      throw e;
    }
  }

  async get(user: AuthUser, id: string): Promise<LibraryItemDetailDto> {
    await this.own(user, id);
    const row = await this.prisma.client.libraryItem.findUniqueOrThrow({
      where: { id },
      include: { ...withCounts, article: true, highlights: true },
    });
    const highlights = [...row.highlights].sort(
      (a, b) =>
        (a.block ?? Infinity) - (b.block ?? Infinity) ||
        a.start - b.start ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
    return {
      ...(await this.toDto(user, row)),
      article: (row.article?.blocks as unknown as ArticleBlock[] | undefined) ?? null,
      highlights: highlights.map(highlightDto),
    };
  }

  async update(user: AuthUser, id: string, body: unknown): Promise<LibraryItemDto> {
    const { finishedOn, ...patch } = parse(updateLibraryItemSchema, body);
    const old = await this.own(user, id);
    if (patch.kind === 'link' && !old.url)
      throw new AppError('validation_failed', 'Ein Link braucht eine Adresse');
    const row = await this.prisma.client.libraryItem.update({
      where: { id },
      data: { ...patch, ...this.follow(old, patch, finishedOn) },
      include: withCounts,
    });
    return this.toDto(user, row);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    await this.own(user, id);
    await this.prisma.client.libraryItem.delete({ where: { id } });
  }

  async refetch(user: AuthUser, id: string): Promise<LibraryItemDetailDto> {
    const item = await this.own(user, id);
    if (!item.url) throw new AppError('validation_failed', 'Der Eintrag hat keine Adresse');
    const { data, article } = await this.load(user, item.url);
    if (!article)
      throw new AppError('bad_request', 'Auf dieser Seite wurde kein Artikeltext gefunden');
    const marks = await this.prisma.client.libraryHighlight.findMany({
      where: { itemId: id, block: { not: null } },
    });
    await this.prisma.client.$transaction([
      this.prisma.client.libraryArticle.upsert({
        where: { itemId: id },
        create: { itemId: id, ...articleData(article) },
        update: { ...articleData(article), fetchedAt: new Date() },
      }),
      // Eigene Änderungen am Eintrag bleiben, nur Fehlendes kommt dazu
      this.prisma.client.libraryItem.update({
        where: { id },
        data: {
          author: item.author ?? data.author,
          description: item.description ?? data.description,
          image: item.image ?? data.image,
          favicon: item.favicon ?? data.favicon,
          ...(item.title === fallbackTitle(item.url) ? { title: data.title } : {}),
        },
      }),
      // Markierungen im neuen Text wiederfinden; sonst bleiben sie als Zitat ohne Stelle
      ...marks.map((m) => {
        const block = article.blocks.findIndex((b) => articleText(b).includes(m.text));
        const start = block < 0 ? 0 : articleText(article.blocks[block]).indexOf(m.text);
        return this.prisma.client.libraryHighlight.update({
          where: { id: m.id },
          data:
            block < 0
              ? { block: null, start: 0, end: 0 }
              : { block, start, end: start + m.text.length },
        });
      }),
    ]);
    return this.get(user, id);
  }

  /** Überschneidet sich eine Markierung mit vorhandenen, wird daraus eine */
  async addHighlight(user: AuthUser, id: string, body: unknown): Promise<LibraryHighlightDto> {
    const input = parse(createLibraryHighlightSchema, body);
    await this.own(user, id);
    const count = await this.prisma.client.libraryHighlight.count({ where: { itemId: id } });
    if (count >= MAX_LIBRARY_HIGHLIGHTS)
      throw new AppError('validation_failed', `Höchstens ${MAX_LIBRARY_HIGHLIGHTS} Markierungen`);
    if ('text' in input)
      return highlightDto(
        await this.prisma.client.libraryHighlight.create({
          data: { itemId: id, text: cleanText(input.text) },
        }),
      );
    const article = await this.prisma.client.libraryArticle.findUnique({ where: { itemId: id } });
    const text = articleText((article?.blocks as unknown as ArticleBlock[])?.[input.block]);
    if (input.end > text.length)
      throw new AppError('validation_failed', 'Die Stelle gibt es im Artikel nicht');
    const row = await this.prisma.client.$transaction(async (tx) => {
      const touching = await tx.libraryHighlight.findMany({
        where: {
          itemId: id,
          block: input.block,
          start: { lte: input.end },
          end: { gte: input.start },
        },
      });
      const start = Math.min(input.start, ...touching.map((h) => h.start));
      const end = Math.max(input.end, ...touching.map((h) => h.end));
      await tx.libraryHighlight.deleteMany({ where: { id: { in: touching.map((h) => h.id) } } });
      return tx.libraryHighlight.create({
        data: { itemId: id, block: input.block, start, end, text: text.slice(start, end) },
      });
    });
    return highlightDto(row);
  }

  async removeHighlight(user: AuthUser, id: string, highlightId: string): Promise<void> {
    await this.own(user, id);
    const { count } = await this.prisma.client.libraryHighlight.deleteMany({
      where: { id: highlightId, itemId: id },
    });
    if (!count) throw notFound('Markierung');
  }

  async setGoal(user: AuthUser, workspaceId: string, body: unknown): Promise<void> {
    await this.perms.requireMember(user.id, workspaceId);
    const { year, target } = parse(libraryGoalSchema, body);
    const key = { userId: user.id, workspaceId, year };
    if (target === null) await this.prisma.client.libraryGoal.deleteMany({ where: key });
    else
      await this.prisma.client.libraryGoal.upsert({
        where: { userId_workspaceId_year: key },
        create: { ...key, target },
        update: { target },
      });
  }

  async createPage(user: AuthUser, id: string): Promise<{ pageId: string }> {
    await this.own(user, id);
    const item = await this.get(user, id);
    if (item.pageId) return { pageId: item.pageId };
    const row = await this.own(user, id);
    const page = await this.pages.create(
      user,
      row.workspaceId,
      parse(createPageSchema, {
        title: item.title,
        icon: { type: 'emoji', value: PAGE_ICONS[item.kind] },
      }),
    );
    const nodes = pageBlocks(item);
    if (nodes.length) await this.collab.appendBlocks(page.id, nodes, user.id);
    await this.prisma.client.libraryItem.update({ where: { id }, data: { pageId: page.id } });
    return { pageId: page.id };
  }

  /** Was sich aus Status und Fortschritt ergibt: angefangen, fertig, Tag des Abschlusses */
  private follow(
    old: Required<Omit<Patch, 'finishedOn'>>,
    patch: Partial<Omit<Patch, 'finishedOn'>>,
    finishedOn?: string,
  ): Patch {
    const kind = (patch.kind ?? old.kind) as LibraryKind;
    const total = !hasLibraryTotal(kind)
      ? null
      : patch.total === undefined
        ? old.total
        : patch.total;
    const max = kind === 'link' ? 100 : kind === 'movie' ? 0 : (total ?? 100_000);
    // Prozent und Seiten lassen sich nicht ineinander umrechnen
    const switched = (kind === 'link') !== (old.kind === 'link');
    let progress = Math.min(patch.progress ?? (switched ? 0 : old.progress), max);
    let status = patch.status ?? old.status;
    if (!patch.status && patch.progress !== undefined && old.status !== 'done') {
      if (total && progress >= total) status = 'done';
      else if (progress > 0) status = 'active';
    }
    const finished = status === 'done';
    if (finished && old.status !== 'done') progress = kind === 'link' ? 100 : (total ?? progress);
    // Noch einmal von vorn
    if (!finished && old.status === 'done' && progress >= max) progress = 0;
    return {
      status,
      progress,
      total,
      ...(finished
        ? finishedOn || old.status !== 'done'
          ? {
              finishedOn: toDate(finishedOn ?? dayInZone(Date.now(), this.env.JOTION_TIMEZONE)),
            }
          : {}
        : { finishedOn: null }),
    };
  }

  private async load(user: AuthUser, url: string) {
    const { preview, html, finalUrl } = await this.previews.page(user, url);
    const title = cleanText(preview.title ?? '').trim() || fallbackTitle(url);
    const article = html ? extractArticle(html, finalUrl, title) : null;
    const text = (s: string | null) => (s ? cleanText(s) : null);
    return {
      article,
      data: {
        title,
        author: article?.author ?? null,
        description: text(preview.description),
        image: preview.image,
        siteName: text(preview.siteName),
        favicon: preview.favicon,
      },
    };
  }

  private async requireSpace(where: { userId: string; workspaceId: string }): Promise<void> {
    if ((await this.prisma.client.libraryItem.count({ where })) >= MAX_LIBRARY_ITEMS)
      throw new AppError('validation_failed', `Höchstens ${MAX_LIBRARY_ITEMS} Einträge`);
  }

  private async own(user: AuthUser, id: string): Promise<LibraryItem> {
    const row = await this.prisma.client.libraryItem.findFirst({ where: { id, userId: user.id } });
    if (!row) throw notFound('Eintrag');
    await this.perms.requireMember(user.id, row.workspaceId);
    return row;
  }

  private async toDto(user: AuthUser, row: Row): Promise<LibraryItemDto> {
    return (await this.toDtos(user, [row]))[0]!;
  }

  private async toDtos(user: AuthUser, rows: Row[]): Promise<LibraryItemDto[]> {
    const ids = rows.flatMap((r) => r.pageId ?? []);
    const pages = ids.length
      ? await this.prisma.client.$queryRaw<{ id: string }[]>`
          SELECT p.id::text FROM pages p
           WHERE p.id = ANY(${ids}::uuid[]) AND p.deleted_at IS NULL
             AND ${PermissionService.visibleSql(user.id)}`
      : [];
    const visible = new Set(pages.map((p) => p.id));
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind as LibraryKind,
      url: r.url,
      title: r.title,
      author: r.author,
      description: r.description,
      image: r.image,
      siteName: r.siteName,
      favicon: r.favicon,
      status: r.status as LibraryStatus,
      progress: r.progress,
      total: r.total,
      rating: r.rating,
      tags: r.tags,
      note: r.note,
      favorite: r.favorite,
      minutes: r.article ? readingMinutes(r.article.words) : null,
      highlightCount: r._count.highlights,
      pageId: r.pageId && visible.has(r.pageId) ? r.pageId : null,
      addedAt: r.createdAt.toISOString(),
      finishedOn: r.finishedOn?.toISOString().slice(0, 10) ?? null,
    }));
  }
}

export function normalizeUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new AppError('bad_request', 'Ungültige URL');
  }
  if (!/^https?:$/.test(u.protocol))
    throw new AppError('bad_request', 'Nur http und https sind erlaubt');
  for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
  u.hash = '';
  if (u.href.length > 2048) throw new AppError('bad_request', 'Die Adresse ist zu lang');
  return u.href;
}

/** Ohne Titel der Seite: Name und Pfad der Adresse */
function fallbackTitle(url: string): string {
  const u = new URL(url);
  return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`.slice(0, 300);
}

const articleData = (a: Article) => ({
  blocks: a.blocks as unknown as Prisma.InputJsonValue,
  words: a.words,
});

const highlightDto = (h: LibraryHighlight): LibraryHighlightDto => ({
  id: h.id,
  itemId: h.itemId,
  block: h.block,
  start: h.start,
  end: h.end,
  text: h.text,
  createdAt: h.createdAt.toISOString(),
});

/** Inhalt der Seite: Link oder Autor, eigene Notiz, Markierungen als Zitate */
function pageBlocks(item: LibraryItemDetailDto): PmNode[] {
  const paragraph = (text: string): PmNode => ({
    type: 'paragraph',
    ...(text ? { content: [{ type: 'text', text }] } : {}),
  });
  const heading = (text: string): PmNode => ({
    type: 'heading',
    attrs: { level: 2 },
    content: [{ type: 'text', text }],
  });
  const lines = (text: string) =>
    text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map(paragraph);
  const facts = [item.author, item.rating ? '★'.repeat(item.rating) : null].filter(Boolean);
  return [
    ...(item.url
      ? [
          {
            type: 'bookmark',
            attrs: {
              url: item.url,
              title: item.title,
              description: item.description,
              image: item.image,
              siteName: item.siteName,
              favicon: item.favicon,
            },
          },
        ]
      : []),
    ...(facts.length ? [paragraph(facts.join(' · '))] : []),
    ...(item.note.trim() ? [heading('Notiz'), ...lines(item.note)] : []),
    ...(item.highlights.length
      ? [
          heading('Markierungen'),
          ...item.highlights.map((h) => ({ type: 'blockquote', content: lines(h.text) })),
        ]
      : []),
  ];
}
