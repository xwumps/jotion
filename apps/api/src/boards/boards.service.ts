import { Injectable } from '@nestjs/common';
import { boardElements, putElements, readElement, type BoardElement } from '@jotion/editor/board';
import {
  createPageSchema,
  type BoardSummaryDto,
  type CreateBoardInput,
  type PageDto,
  type PageIcon,
} from '@jotion/shared';
import { CollabService } from '../collab/collab.service';
import { DocStore } from '../collab/doc-store';
import type { AuthUser } from '../common/request-context';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { PermissionService } from '../permissions/permission.service';

const MAX_BOARDS = 200;
/** Vorschau: so viele Elemente, Punkte je Strich und Zeichen je Text reichen für die kleine Karte */
const PREVIEW_ELEMENTS = 250;
const PREVIEW_POINTS = 40;
const PREVIEW_TEXT = 200;
/** So viele Vorschauen bleiben gelesen im Speicher */
const CACHE_MAX = 200;
/** Symbol neuer Whiteboards (Material Design Icon "draw") */
const BOARD_ICON: PageIcon = {
  type: 'icon',
  name: 'draw',
  path: 'M9.75 20.85C11.53 20.15 11.14 18.22 10.24 17C9.35 15.75 8.12 14.89 6.88 14.06C6 13.5 5.19 12.8 4.54 12C4.26 11.67 3.69 11.06 4.27 10.94C4.86 10.82 5.88 11.4 6.4 11.62C7.31 12 8.21 12.44 9.05 12.96L10.06 11.26C8.5 10.23 6.5 9.32 4.64 9.05C3.58 8.89 2.46 9.11 2.1 10.26C1.78 11.25 2.29 12.25 2.87 13.03C4.24 14.86 6.37 15.74 7.96 17.32C8.3 17.65 8.71 18.04 8.91 18.5C9.12 18.94 9.07 18.97 8.6 18.97C7.36 18.97 5.81 18 4.8 17.36L3.79 19.06C5.32 20 7.88 21.47 9.75 20.85M20.84 5.25C21.06 5.03 21.06 4.67 20.84 4.46L19.54 3.16C19.33 2.95 18.97 2.95 18.76 3.16L17.74 4.18L19.82 6.26M11 10.92V13H13.08L19.23 6.85L17.15 4.77L11 10.92Z',
  color: 'orange',
};

interface Preview {
  revision: string;
  count: number;
  elements: BoardElement[];
}

/**
 * Whiteboards. Ein Board ist eine Seite mit settings.board; seine Elemente stehen im Yjs-Dokument
 * der Seite. Hier entstehen nur die Übersicht und neue Boards.
 */
@Injectable()
export class BoardsService {
  private readonly cache = new Map<string, Preview>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly pages: PagesService,
    private readonly store: DocStore,
    private readonly collab: CollabService,
  ) {}

  async list(user: AuthUser, workspaceId: string): Promise<BoardSummaryDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = await this.prisma.client.$queryRaw<
      {
        id: string;
        title: string;
        icon: PageIcon | null;
        private: boolean;
        last_edited_at: Date;
        editor: string;
        revision: string;
      }[]
    >`
      SELECT p.id::text, p.title, p.icon, p.scope = 'PRIVATE' AS private, p.last_edited_at,
             COALESCE(e.name, '') AS editor,
             concat_ws('.', d.version, (SELECT max(u.id) FROM page_doc_updates u WHERE u.page_id = p.id)) AS revision
        FROM pages p
        LEFT JOIN page_docs d ON d.page_id = p.id
        LEFT JOIN users e ON e.id = p.last_edited_by_id
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.settings->>'board' = 'true'
         AND p.kind = 'PAGE' AND p.deleted_at IS NULL AND p.archived_at IS NULL AND NOT p.is_template
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.last_edited_at DESC, p.id LIMIT ${MAX_BOARDS}`;
    const out: BoardSummaryDto[] = [];
    for (const r of rows) {
      const { count, elements } = await this.preview(r.id, r.revision);
      out.push({
        pageId: r.id,
        title: r.title,
        icon: r.icon,
        private: r.private,
        lastEditedAt: r.last_edited_at.toISOString(),
        lastEditedBy: r.editor,
        count,
        preview: elements,
      });
    }
    return out;
  }

  async create(user: AuthUser, workspaceId: string, input: CreateBoardInput): Promise<PageDto> {
    const page = await this.pages.create(
      user,
      workspaceId,
      createPageSchema.parse({ title: input.title, icon: BOARD_ICON, parentId: input.parentId }),
      { board: true },
    );
    const elements = (input.elements ?? [])
      .map((raw) => readElement(String(raw.id), raw))
      .filter((e): e is BoardElement => e !== null);
    if (elements.length)
      await this.collab.edit(page.id, user.id, (doc) => putElements(doc, elements));
    return page;
  }

  private async preview(pageId: string, revision: string): Promise<Preview> {
    const hit = this.cache.get(pageId);
    if (hit?.revision === revision) return hit;
    const doc = await this.store.loadDoc(pageId);
    const all = boardElements(doc);
    doc.destroy();
    const entry: Preview = {
      revision,
      count: all.length,
      elements: all.slice(0, PREVIEW_ELEMENTS).map((el) => ({
        ...el,
        text: el.text.slice(0, PREVIEW_TEXT),
        ...(el.pts ? { pts: thin(el.pts) } : {}),
      })),
    };
    this.cache.delete(pageId);
    this.cache.set(pageId, entry);
    if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
    return entry;
  }
}

/** Jeden n-ten Punkt eines Strichs behalten, den letzten immer */
function thin(pts: number[]): number[] {
  const n = pts.length / 3;
  const step = Math.ceil(n / PREVIEW_POINTS);
  if (step <= 1) return pts;
  const out: number[] = [];
  for (let i = 0; i < n - 1; i += step) out.push(...pts.slice(i * 3, i * 3 + 3));
  out.push(...pts.slice(-3));
  return out;
}
