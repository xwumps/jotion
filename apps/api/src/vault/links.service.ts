import { Injectable } from '@nestjs/common';
import { docToJson, pageIdFromHref, type PMJson } from '@jotion/editor/projection';
import type { BacklinkContextDto, PageIcon, SnippetDto, UnlinkedMentionDto } from '@jotion/shared';
import { DocStore } from '../collab/doc-store';
import type { AuthUser } from '../common/request-context';
import { fold, makeSnippet } from '../content/search.service';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

/** Ausschnitte nur für die zuletzt bearbeiteten Seiten: dafür wird deren Inhalt geladen */
const MAX_CONTEXT_PAGES = 30;
const MAX_PER_PAGE = 3;
const MAX_UNLINKED = 30;
/** Kürzere Titel stehen zufällig in fast jedem Text */
const MIN_TITLE = 3;
const RADIUS = 90;

/** Verweise auf eine Seite: Textstellen und Erwähnungen ohne Link. */
@Injectable()
export class LinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly store: DocStore,
  ) {}

  /** Textausschnitte um die Verweise auf eine Seite, je verweisender Seite. */
  async context(user: AuthUser, pageId: string): Promise<BacklinkContextDto> {
    const { page } = await this.perms.requirePage(user.id, pageId);
    const sources = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT p.id::text FROM pages p
       WHERE p.id IN (SELECT r.page_id FROM block_references r
                       WHERE r.target_type = 'page' AND r.target_id = ${pageId}::uuid)
         AND p.id <> ${pageId}::uuid AND p.deleted_at IS NULL
         AND p.kind NOT IN ('ROW_TEMPLATE', 'SYNCED_BLOCK')
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.last_edited_at DESC LIMIT ${MAX_CONTEXT_PAGES}`;
    const found = new Map<string, Fragment[][]>();
    const others = new Set<string>();
    for (const { id } of sources) {
      const doc = await this.store.loadDoc(id);
      const hits = blocksLinkingTo(docToJson(doc), pageId).slice(0, MAX_PER_PAGE);
      doc.destroy();
      for (const f of hits.flat()) if (f.pageId && f.pageId !== pageId) others.add(f.pageId);
      found.set(id, hits);
    }
    // Titel anderer erwähnter Seiten nur, soweit der Nutzer sie sehen darf
    const titles = new Map([[pageId, page.title]]);
    if (others.size) {
      const rows = await this.prisma.client.$queryRaw<{ id: string; title: string }[]>`
        SELECT p.id::text, p.title FROM pages p
         WHERE p.id = ANY(${[...others]}::uuid[]) AND p.workspace_id = ${page.workspaceId}::uuid
           AND p.deleted_at IS NULL AND ${PermissionService.visibleSql(user.id)}`;
      for (const r of rows) titles.set(r.id, r.title);
    }
    const out: BacklinkContextDto = {};
    for (const [id, hits] of found) {
      const snippets = hits
        .map((f) => toSnippet(f, pageId, titles))
        .filter((s): s is SnippetDto => s !== null);
      if (snippets.length) out[id] = snippets;
    }
    return out;
  }

  /** Seiten, in deren Text der Titel als eigenes Wort vorkommt, die aber nicht darauf verweisen. */
  async unlinked(user: AuthUser, pageId: string): Promise<UnlinkedMentionDto[]> {
    const { page } = await this.perms.requirePage(user.id, pageId);
    await this.perms.requireMember(user.id, page.workspaceId);
    const title = page.title.trim().replace(/\s+/g, ' ');
    if (title.length < MIN_TITLE || title.length > 200) return [];
    const like = `%${title.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    // Wortgrenzen selbst: \m und \M passen nicht, wenn der Titel mit einem Satzzeichen beginnt
    const word = `(^|[^[:alnum:]_])${title.replace(/[^\p{L}\p{N}\s]/gu, '\\$&')}($|[^[:alnum:]_])`;
    const rows = await this.prisma.client.$queryRaw<
      {
        id: string;
        title: string;
        icon: PageIcon | null;
        path: string | null;
        block_id: string;
        text: string;
      }[]
    >`
      SELECT p.id::text, p.title, p.icon, hit.block_id, hit.text,
             (SELECT string_agg(NULLIF(a.title, ''), ' / ' ORDER BY nlevel(a.path))
                FROM pages a WHERE a.path @> p.path AND a.id <> p.id
                 AND ${PermissionService.visibleSql(user.id, 'a')}) AS path
        FROM (SELECT DISTINCT ON (b.page_id) b.page_id, b.id AS block_id, b.plain_text AS text
                FROM blocks b JOIN pages q ON q.id = b.page_id
               WHERE q.workspace_id = ${page.workspaceId}::uuid AND q.id <> ${pageId}::uuid
                 AND q.deleted_at IS NULL AND b.type <> 'codeBlock'
                 AND jotion_unaccent(b.plain_text) ILIKE jotion_unaccent(${like})
                 AND jotion_unaccent(b.plain_text) ~* jotion_unaccent(${word})
               ORDER BY b.page_id, b.position) hit
        JOIN pages p ON p.id = hit.page_id
       WHERE p.kind NOT IN ('ROW_TEMPLATE', 'SYNCED_BLOCK')
         AND NOT EXISTS (SELECT 1 FROM block_references r
                          WHERE r.page_id = p.id AND r.target_type = 'page' AND r.target_id = ${pageId}::uuid)
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.last_edited_at DESC LIMIT ${MAX_UNLINKED}`;
    return rows.map((r) => {
      const { snippet, highlights } = makeSnippet(r.text, [fold(title)]);
      return {
        id: r.id,
        title: r.title,
        icon: r.icon,
        path: r.path ?? '',
        blockId: r.block_id,
        text: snippet,
        highlights,
      };
    });
  }
}

interface Fragment {
  blockId: string;
  text: string;
  /** Erwähnte Seite: ihr Titel kommt erst beim Zusammensetzen dazu */
  pageId?: string;
  hit?: boolean;
}

/** Blöcke, deren Fließtext auf die Seite verweist, als Textstücke. */
export function blocksLinkingTo(doc: PMJson, pageId: string): Fragment[][] {
  const out: Fragment[][] = [];
  const visit = (node: PMJson, blockId: string) => {
    const id = typeof node.attrs?.id === 'string' ? node.attrs.id : blockId;
    const inline = (node.content ?? []).some((c) => c.type === 'text' || c.type === 'mention');
    if (!inline) {
      for (const c of node.content ?? []) visit(c, id);
      return;
    }
    const parts = node.content!.map((c): Fragment => {
      if (c.type === 'text') {
        const link = c.marks?.find((m) => m.type === 'link')?.attrs?.href;
        return { blockId: id, text: c.text ?? '', hit: pageIdFromHref(link) === pageId };
      }
      if (c.type === 'mention') {
        const a = c.attrs ?? {};
        if (a.kind === 'page') {
          const target = String(a.targetId ?? '').toLowerCase();
          return { blockId: id, text: '', pageId: target, hit: target === pageId };
        }
        return { blockId: id, text: `@${String(a.label ?? a.date ?? '')}` };
      }
      return { blockId: id, text: c.type === 'hardBreak' ? ' ' : String(c.attrs?.latex ?? '') };
    });
    if (parts.some((p) => p.hit)) out.push(parts);
  };
  visit(doc, '');
  return out;
}

function toSnippet(
  parts: Fragment[],
  pageId: string,
  titles: Map<string, string>,
): SnippetDto | null {
  let text = '';
  let own = '';
  const marks: [number, number][] = [];
  for (const p of parts) {
    const t = p.pageId ? titles.get(p.pageId) || '…' : p.text.replace(/\s+/g, ' ');
    if (p.hit) marks.push([text.length, text.length + t.length]);
    if (!p.pageId) own += t;
    text += t;
  }
  // Nur der Link ohne Text daneben sagt nicht mehr als der Seitentitel darüber
  if (!own.trim() || !marks.length) return null;
  const start = Math.max(0, marks[0]![0] - RADIUS);
  const end = Math.min(text.length, marks[0]![1] + RADIUS);
  const prefix = start > 0 ? '…' : '';
  const shift = prefix.length - start;
  return {
    blockId: parts[0]!.blockId,
    text: `${prefix}${text.slice(start, end)}${end < text.length ? '…' : ''}`,
    highlights: marks
      .filter(([a, b]) => a >= start && b <= end)
      .map(([a, b]) => [a + shift, b + shift]),
  };
}
