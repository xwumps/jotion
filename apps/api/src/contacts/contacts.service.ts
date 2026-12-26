import { Injectable } from '@nestjs/common';
import { Prisma, type Contact } from '@jotion/db';
import {
  contactMatcher,
  createContactSchema,
  importContactsSchema,
  MAX_CONTACTS,
  parseVcards,
  updateContactSchema,
  writeVcards,
  type ContactBirthdayDto,
  type ContactColor,
  type ContactDto,
  type ContactEntry,
  type ContactImportDto,
  type GiftIdea,
  type PageIcon,
  type VcardContact,
} from '@jotion/shared';
import { z } from 'zod';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

type Input = z.output<typeof updateContactSchema>;
type Page = NonNullable<ContactDto['page']>;

/** Kontakte gehören immer genau einem Nutzer; andere sehen sie nie, auch keine Owner. */
@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  async list(user: AuthUser, workspaceId: string): Promise<ContactDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.contact.findMany({
      where: { userId: user.id, workspaceId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return this.toDtos(user, rows);
  }

  async birthdays(user: AuthUser, workspaceId: string): Promise<ContactBirthdayDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.contact.findMany({
      where: { userId: user.id, workspaceId, birthday: { not: null } },
      select: { id: true, name: true, birthday: true, color: true, icon: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => ({
      ...r,
      birthday: r.birthday!,
      color: r.color as ContactColor | null,
      icon: r.icon as PageIcon | null,
    }));
  }

  async get(user: AuthUser, id: string): Promise<ContactDto> {
    return this.toDto(user, await this.own(user, id));
  }

  async create(user: AuthUser, workspaceId: string, body: unknown): Promise<ContactDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { name, ...rest } = parse(createContactSchema, body);
    const owner = { userId: user.id, workspaceId };
    await this.requireSpace(owner, 1);
    await this.checkPage(user, workspaceId, rest.pageId);
    const row = await this.prisma.client.contact.create({
      data: { ...owner, name, ...columns(rest) },
    });
    return this.toDto(user, row);
  }

  async update(user: AuthUser, id: string, body: unknown): Promise<ContactDto> {
    const input = parse(updateContactSchema, body);
    const old = await this.own(user, id);
    await this.checkPage(user, old.workspaceId, input.pageId);
    const row = await this.prisma.client.contact.update({ where: { id }, data: columns(input) });
    return this.toDto(user, row);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    await this.own(user, id);
    await this.prisma.client.contact.delete({ where: { id } });
  }

  async export(user: AuthUser, workspaceId: string, contactId?: string): Promise<string> {
    const all = await this.list(user, workspaceId);
    const list = contactId ? all.filter((c) => c.id === contactId) : all;
    if (contactId && !list.length) throw notFound('Kontakt');
    return writeVcards(list);
  }

  /** Zeigt mit dryRun nur, was in der Datei steht; sonst entstehen die Kontakte, die es noch nicht gibt */
  async import(user: AuthUser, workspaceId: string, body: unknown): Promise<ContactImportDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const { vcf, dryRun, only } = parse(importContactsSchema, body);
    const cards = parseVcards(vcf);
    if (!cards.length)
      throw new AppError('bad_request', 'In der Datei wurden keine Kontakte gefunden');
    if (cards.length > MAX_CONTACTS)
      throw new AppError('validation_failed', `Höchstens ${MAX_CONTACTS} Kontakte je Datei`);

    const owner = { userId: user.id, workspaceId };
    const known = contactMatcher<
      { id: string | null } & Pick<VcardContact, 'name' | 'phones' | 'emails'>
    >();
    const rows = await this.prisma.client.contact.findMany({
      where: owner,
      select: { id: true, name: true, phones: true, emails: true },
    });
    for (const r of rows) known.add({ ...r, phones: list(r.phones), emails: list(r.emails) });
    const entries = cards.map((c, index) => {
      const same = known.find(c);
      known.add({ id: null, name: c.name, phones: c.phones, emails: c.emails });
      return {
        index,
        name: c.name,
        phone: c.phones[0]?.value ?? null,
        email: c.emails[0]?.value ?? null,
        birthday: c.birthday,
        duplicate: same && { id: same.id, name: same.name },
      };
    });
    if (dryRun) return { entries, created: 0 };

    const picked = new Set(only ?? entries.filter((e) => !e.duplicate).map((e) => e.index));
    const chosen = cards.filter((_, i) => picked.has(i));
    await this.requireSpace(owner, chosen.length);
    const { count } = await this.prisma.client.contact.createMany({
      data: chosen.map((c) => ({ ...owner, name: c.name, ...columns(c) })),
    });
    return { entries, created: count };
  }

  private async requireSpace(
    where: { userId: string; workspaceId: string },
    more: number,
  ): Promise<void> {
    if (more && (await this.prisma.client.contact.count({ where })) + more > MAX_CONTACTS)
      throw new AppError('validation_failed', `Höchstens ${MAX_CONTACTS} Kontakte`);
  }

  /** Verknüpfen geht nur mit sichtbaren Seiten desselben Workspace */
  private async checkPage(user: AuthUser, workspaceId: string, pageId?: string | null) {
    if (!pageId) return;
    const { page } = await this.perms.requirePage(user.id, pageId);
    if (page.workspaceId !== workspaceId) throw notFound('Seite');
  }

  private async own(user: AuthUser, id: string): Promise<Contact> {
    const row = await this.prisma.client.contact.findFirst({ where: { id, userId: user.id } });
    if (!row) throw notFound('Kontakt');
    await this.perms.requireMember(user.id, row.workspaceId);
    return row;
  }

  private async toDto(user: AuthUser, row: Contact): Promise<ContactDto> {
    return (await this.toDtos(user, [row]))[0]!;
  }

  private async toDtos(user: AuthUser, rows: Contact[]): Promise<ContactDto[]> {
    const ids = rows.flatMap((r) => r.pageId ?? []);
    const pages = ids.length
      ? await this.prisma.client.$queryRaw<Page[]>`
          SELECT p.id::text, p.title, p.icon FROM pages p
           WHERE p.id = ANY(${ids}::uuid[]) AND p.deleted_at IS NULL
             AND ${PermissionService.visibleSql(user.id)}`
      : [];
    const visible = new Map(pages.map((p) => [p.id, p]));
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      nickname: r.nickname,
      phones: list(r.phones),
      emails: list(r.emails),
      addresses: list(r.addresses),
      birthday: r.birthday,
      groups: r.groups,
      note: r.note,
      gifts: r.gifts as unknown as GiftIdea[],
      color: r.color as ContactColor | null,
      icon: r.icon as PageIcon | null,
      page: (r.pageId && visible.get(r.pageId)) || null,
      lastContact: r.lastContact?.toISOString().slice(0, 10) ?? null,
      remindWeeks: r.remindWeeks,
      addedAt: r.createdAt.toISOString(),
    }));
  }
}

const list = (json: Prisma.JsonValue) => json as unknown as ContactEntry[];

/** Geprüfte Eingaben als Spalten */
const columns = ({ icon, lastContact, ...rest }: Input) => ({
  ...rest,
  ...(icon !== undefined && {
    icon: icon ? (icon as Prisma.InputJsonValue) : Prisma.DbNull,
  }),
  ...(lastContact !== undefined && {
    lastContact: lastContact ? new Date(`${lastContact}T00:00:00Z`) : null,
  }),
});
