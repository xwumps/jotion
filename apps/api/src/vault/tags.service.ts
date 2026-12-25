import { Injectable } from '@nestjs/common';
import {
  type ContentSearchResultDto,
  type PageIcon,
  TAG_PAGES_MAX,
  type TagDto,
} from '@jotion/shared';
import type { AuthUser } from '../common/request-context';
import { fold, makeSnippet } from '../content/search.service';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

const MAX_TAGS = 2000;

/** Tags aus dem Text der Seiten (page_tags). "a/b" gehört auch zu "a". */
@Injectable()
export class TagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  /** Alle Tags auf sichtbaren Seiten, auch die Ebenen darüber, mit Anzahl der Seiten. */
  async list(user: AuthUser, workspaceId: string): Promise<TagDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.$queryRaw<TagDto[]>`
      SELECT array_to_string((string_to_array(t.tag, '/'))[1:n], '/') AS tag,
             mode() WITHIN GROUP (ORDER BY array_to_string((string_to_array(t.label, '/'))[1:n], '/')) AS label,
             count(DISTINCT t.page_id)::int AS count
        FROM page_tags t JOIN pages p ON p.id = t.page_id,
             generate_series(1, cardinality(string_to_array(t.tag, '/'))) n
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.deleted_at IS NULL
         AND p.kind NOT IN ('ROW_TEMPLATE', 'SYNCED_BLOCK')
         AND ${PermissionService.visibleSql(user.id)}
       GROUP BY 1 ORDER BY count DESC, 1 LIMIT ${MAX_TAGS}`;
    return rows.sort((a, b) => a.tag.localeCompare(b.tag, user.locale ?? 'de'));
  }

  /** Seiten mit einem Tag oder einem seiner Untertags, zuletzt bearbeitete zuerst. */
  async pages(
    user: AuthUser,
    workspaceId: string,
    name: string,
  ): Promise<ContentSearchResultDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const tag = name.replace(/^#/, '').normalize('NFC').toLowerCase();
    const below = `${tag.replace(/[\\%_]/g, (m) => `\\${m}`)}/%`;
    const rows = await this.prisma.client.$queryRaw<
      {
        id: string;
        title: string;
        icon: PageIcon | null;
        path: string | null;
        lastEditedAt: Date;
        archived: boolean;
        block_id: string;
        label: string;
        text: string | null;
      }[]
    >`
      SELECT p.id::text, p.title, p.icon, p.last_edited_at AS "lastEditedAt",
             p.archived_at IS NOT NULL AS archived, hit.block_id, hit.label, b.plain_text AS text,
             (SELECT string_agg(NULLIF(a.title, ''), ' / ' ORDER BY nlevel(a.path))
                FROM pages a WHERE a.path @> p.path AND a.id <> p.id
                 AND ${PermissionService.visibleSql(user.id, 'a')}) AS path
        FROM (SELECT DISTINCT ON (t.page_id) t.page_id, t.block_id, t.label
                FROM page_tags t JOIN pages q ON q.id = t.page_id
               WHERE q.workspace_id = ${workspaceId}::uuid AND q.deleted_at IS NULL
                 AND (t.tag = ${tag} OR t.tag LIKE ${below})
               ORDER BY t.page_id, t.tag) hit
        JOIN pages p ON p.id = hit.page_id
        LEFT JOIN blocks b ON b.page_id = hit.page_id AND b.id = hit.block_id
       WHERE p.kind NOT IN ('ROW_TEMPLATE', 'SYNCED_BLOCK')
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.last_edited_at DESC LIMIT ${TAG_PAGES_MAX}`;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      icon: r.icon,
      path: r.path ?? '',
      lastEditedAt: r.lastEditedAt.toISOString(),
      archived: r.archived,
      blockId: r.block_id,
      ...(r.text ? makeSnippet(r.text, [fold(`#${r.label}`)]) : { snippet: null, highlights: [] }),
    }));
  }
}
