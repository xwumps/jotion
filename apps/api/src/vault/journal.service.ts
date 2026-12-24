import { Injectable } from '@nestjs/common';
import type { Page } from '@jotion/db';
import {
  journalDaySchema,
  type JournalDto,
  type JournalNoteDto,
  type JournalOpenDto,
  type journalMonthSchema,
  type journalSettingsSchema,
  type PageIcon,
} from '@jotion/shared';
import type { z } from 'zod';
import { AppError } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { atLeast, PermissionService } from '../permissions/permission.service';
import { PageCopier } from '../templates/page-copier';

const RECENT = 8;

/**
 * Tagesnotizen: private Unterseiten einer Sammelseite, je Nutzer, Workspace und Tag eine. Gefunden
 * werden sie über journal_entries, Titel und Ort der Seite darf der Nutzer also ändern.
 */
@Injectable()
export class JournalService {
  /** Anlegen je Nutzer nacheinander, damit zwei gleichzeitige Klicks dieselbe Notiz öffnen */
  private readonly running = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly pages: PagesService,
    private readonly copier: PageCopier,
  ) {}

  /** Notiz eines Tages; fehlt sie (oder liegt sie im Papierkorb), entsteht eine neue. */
  async open(user: AuthUser, workspaceId: string, day: string): Promise<JournalOpenDto> {
    const date = parse(journalDaySchema, day);
    await this.perms.requireMember(user.id, workspaceId);
    const key = `${user.id}:${workspaceId}`;
    const before = this.running.get(key) ?? Promise.resolve();
    const run = before
      .catch(() => undefined)
      .then(() => this.findOrCreate(user, workspaceId, date));
    this.running.set(key, run);
    try {
      return await run;
    } finally {
      if (this.running.get(key) === run) this.running.delete(key);
    }
  }

  async overview(
    user: AuthUser,
    workspaceId: string,
    { month }: z.output<typeof journalMonthSchema>,
  ): Promise<JournalDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const first = `${month}-01`;
    const [days, recent, settings] = await Promise.all([
      this.prisma.client.$queryRaw<{ date: string }[]>`
        SELECT to_char(e.date, 'YYYY-MM-DD') AS date
          FROM journal_entries e JOIN pages p ON p.id = e.page_id
         WHERE e.user_id = ${user.id}::uuid AND e.workspace_id = ${workspaceId}::uuid
           AND e.date BETWEEN ${first}::date - 7 AND ${first}::date + 45
           AND p.workspace_id = e.workspace_id AND p.deleted_at IS NULL
           AND ${PermissionService.visibleSql(user.id)}
         ORDER BY e.date`,
      this.prisma.client.$queryRaw<
        (Omit<JournalNoteDto, 'pageId' | 'excerpt'> & { page_id: string; excerpt: string | null })[]
      >`
        SELECT to_char(e.date, 'YYYY-MM-DD') AS date, p.id::text AS page_id, p.title, p.icon,
               (SELECT left(string_agg(b.plain_text, ' · ' ORDER BY b.position), 240)
                  FROM (SELECT plain_text, position FROM blocks
                         WHERE page_id = p.id AND plain_text <> '' AND parent_block_id IS NULL
                         ORDER BY position LIMIT 5) b) AS excerpt
          FROM journal_entries e JOIN pages p ON p.id = e.page_id
         WHERE e.user_id = ${user.id}::uuid AND e.workspace_id = ${workspaceId}::uuid
           AND p.workspace_id = e.workspace_id AND p.deleted_at IS NULL
           AND ${PermissionService.visibleSql(user.id)}
         ORDER BY e.date DESC LIMIT ${RECENT}`,
      this.prisma.client.journalSettings.findUnique({
        where: { userId_workspaceId: { userId: user.id, workspaceId } },
      }),
    ]);
    const template = await this.template(user, workspaceId, settings?.templatePageId ?? null);
    return {
      days: days.map((d) => d.date),
      recent: recent.map((r) => ({
        date: r.date,
        pageId: r.page_id,
        title: r.title,
        icon: r.icon,
        excerpt: r.excerpt ?? '',
      })),
      template: template && {
        id: template.id,
        title: template.title,
        icon: (template.icon as PageIcon | null) ?? null,
      },
    };
  }

  async setTemplate(
    user: AuthUser,
    workspaceId: string,
    { templatePageId }: z.output<typeof journalSettingsSchema>,
  ): Promise<void> {
    await this.perms.requireMember(user.id, workspaceId);
    if (templatePageId) {
      const { page } = await this.perms.requirePage(user.id, templatePageId);
      if (page.workspaceId !== workspaceId) throw new AppError('not_found', 'Seite nicht gefunden');
      if (page.kind !== 'PAGE')
        throw new AppError('bad_request', 'Als Vorlage geht nur eine normale Seite');
      if (await this.hasHiddenPages(user.id, page.id))
        throw new AppError(
          'forbidden',
          'Die Vorlage enthält Unterseiten, die du nicht sehen darfst',
        );
    }
    await this.prisma.client.journalSettings.upsert({
      where: { userId_workspaceId: { userId: user.id, workspaceId } },
      create: { userId: user.id, workspaceId, templatePageId },
      update: { templatePageId },
    });
  }

  // ---------------------------------------------------------------- Hilfen

  private async find(userId: string, workspaceId: string, date: string): Promise<string | null> {
    const [row] = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT p.id::text FROM journal_entries e JOIN pages p ON p.id = e.page_id
       WHERE e.user_id = ${userId}::uuid AND e.workspace_id = ${workspaceId}::uuid
         AND e.date = ${date}::date AND p.workspace_id = e.workspace_id AND p.deleted_at IS NULL
         AND ${PermissionService.visibleSql(userId)}`;
    return row?.id ?? null;
  }

  private async findOrCreate(
    user: AuthUser,
    workspaceId: string,
    date: string,
  ): Promise<JournalOpenDto> {
    const existing = await this.find(user.id, workspaceId, date);
    if (existing) return { pageId: existing, created: false };

    const settings = await this.prisma.client.journalSettings.findUnique({
      where: { userId_workspaceId: { userId: user.id, workspaceId } },
    });
    const root = await this.root(user, workspaceId, settings?.rootPageId ?? null);
    // Neueste oben: vor die nächstältere Notiz in der Sammelseite
    const [older] = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT p.id::text FROM journal_entries e JOIN pages p ON p.id = e.page_id
       WHERE e.user_id = ${user.id}::uuid AND e.workspace_id = ${workspaceId}::uuid
         AND e.date < ${date}::date AND p.parent_id = ${root.id}::uuid AND p.deleted_at IS NULL
       ORDER BY e.date DESC LIMIT 1`;
    const beforeId = older?.id ?? null;

    const english = user.locale === 'en';
    const locale = english ? 'en-GB' : 'de-DE';
    const noon = new Date(`${date}T12:00:00Z`);
    const title = noon.toLocaleDateString(locale, { dateStyle: 'full', timeZone: 'UTC' });
    const template = await this.template(user, workspaceId, settings?.templatePageId ?? null);
    let pageId: string;
    if (template) {
      const short = noon.toLocaleDateString(locale, { timeZone: 'UTC' });
      const copy = await this.copier.copy(
        user,
        template.id,
        { workspaceId, parentId: root.id, scope: root.scope, ownerId: root.ownerId, beforeId },
        {
          title,
          vars: {
            '@heute': short,
            '@today': short,
            '@ersteller': user.name,
            '@creator': user.name,
          },
        },
      );
      pageId = copy.root.id;
    } else {
      const page = await this.pages.create(user, workspaceId, {
        title,
        parentId: root.id,
        ...(beforeId ? { beforeId } : {}),
        insertBlock: true,
      });
      pageId = page.id;
    }
    // Der Primärschlüssel verhindert zwei Notizen je Tag auch bei mehreren API-Prozessen: ein noch
    // gültiger Eintrag bleibt stehen, dann gilt dessen Seite. Ein Eintrag auf eine Seite im
    // Papierkorb (oder in einem anderen Workspace) wird ersetzt.
    const taken = await this.prisma.client.$executeRaw`
      INSERT INTO journal_entries (user_id, workspace_id, date, page_id)
      VALUES (${user.id}::uuid, ${workspaceId}::uuid, ${date}::date, ${pageId}::uuid)
      ON CONFLICT (user_id, workspace_id, date) DO UPDATE SET page_id = EXCLUDED.page_id
       WHERE NOT EXISTS (SELECT 1 FROM pages p WHERE p.id = journal_entries.page_id
                           AND p.workspace_id = journal_entries.workspace_id AND p.deleted_at IS NULL
                           AND ${PermissionService.visibleSql(user.id)})`;
    if (!taken) {
      const winner = await this.find(user.id, workspaceId, date);
      if (winner) {
        await this.pages.trash(user, pageId);
        return { pageId: winner, created: false };
      }
    }
    return { pageId, created: true };
  }

  /** Private Sammelseite; fehlt sie oder ist sie nicht mehr bearbeitbar, entsteht eine neue. */
  private async root(
    user: AuthUser,
    workspaceId: string,
    id: string | null,
  ): Promise<Pick<Page, 'id' | 'scope' | 'ownerId'>> {
    if (id) {
      const page = await this.prisma.client.page.findFirst({
        where: { id, workspaceId, deletedAt: null, kind: 'PAGE' },
      });
      if (page && atLeast(await this.perms.level(user.id, id), 'edit')) return page;
    }
    const page = await this.pages.create(user, workspaceId, {
      title: user.locale === 'en' ? 'Daily notes' : 'Tagesnotizen',
      icon: { type: 'emoji', value: '🗓️' },
      scope: 'PRIVATE',
      insertBlock: false,
    });
    await this.prisma.client.journalSettings.upsert({
      where: { userId_workspaceId: { userId: user.id, workspaceId } },
      create: { userId: user.id, workspaceId, rootPageId: page.id },
      update: { rootPageId: page.id },
    });
    return page;
  }

  /** Vorlage, soweit es sie noch gibt und der Nutzer sie sehen darf */
  private async template(
    user: AuthUser,
    workspaceId: string,
    id: string | null,
  ): Promise<Page | null> {
    if (!id) return null;
    const page = await this.prisma.client.page.findFirst({
      where: { id, workspaceId, deletedAt: null, kind: 'PAGE' },
    });
    if (!page || !atLeast(await this.perms.level(user.id, id), 'view')) return null;
    return (await this.hasHiddenPages(user.id, id)) ? null : page;
  }

  /** Eine Kopie nimmt alle Unterseiten mit, auch gesperrte: solche Seiten taugen nicht als Vorlage */
  private async hasHiddenPages(userId: string, id: string): Promise<boolean> {
    const [row] = await this.prisma.client.$queryRaw<{ hidden: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pages p
                      WHERE p.path <@ (SELECT path FROM pages WHERE id = ${id}::uuid)
                        AND p.deleted_at IS NULL
                        AND NOT ${PermissionService.visibleSql(userId)}) AS hidden`;
    return !!row?.hidden;
  }
}
