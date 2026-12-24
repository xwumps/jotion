import { Injectable } from '@nestjs/common';
import { Prisma } from '@jotion/db';
import {
  GRAPH_MAX_NODES,
  type GraphDto,
  type graphQuerySchema,
  type PageIcon,
} from '@jotion/shared';
import type { z } from 'zod';
import type { AuthUser } from '../common/request-context';
import { notFound } from '../common/errors';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

interface Node {
  id: string;
  title: string;
  icon: PageIcon | null;
  kind: 'PAGE' | 'DATABASE' | 'DATABASE_ROW';
  scope: 'TEAM' | 'PRIVATE';
  parent_id: string | null;
}

/** Schutz vor riesigen Datenbanken: mehr Seiten werden nicht geladen (zuletzt bearbeitete zuerst) */
const MAX_LOADED = 20_000;

/** Seiten eines Workspace und ihre Verweise, nur was der Nutzer sehen darf. */
@Injectable()
export class GraphService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  async graph(
    user: AuthUser,
    workspaceId: string,
    query: z.output<typeof graphQuerySchema>,
  ): Promise<GraphDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = query.rows || !!query.page;
    const kinds = rows
      ? Prisma.sql`'PAGE', 'DATABASE', 'DATABASE_ROW'`
      : Prisma.sql`'PAGE', 'DATABASE'`;
    const [all, edges] = await Promise.all([
      this.prisma.client.$queryRaw<Node[]>`
        SELECT p.id::text, p.title, p.icon, p.kind::text AS kind, p.scope::text AS scope, p.parent_id::text
          FROM pages p
         WHERE p.workspace_id = ${workspaceId}::uuid AND p.deleted_at IS NULL
           AND p.archived_at IS NULL AND p.kind IN (${kinds})
           AND ${PermissionService.visibleSql(user.id)}
         ORDER BY p.last_edited_at DESC LIMIT ${MAX_LOADED}`,
      // Unterseiten-Blöcke sind keine Verweise (die Hierarchie steht in parent); ein Synced Block
      // zählt für die Seite, auf der er entstanden ist. Dazu Relationen zwischen Zeilen.
      this.prisma.client.$queryRaw<{ a: string; b: string }[]>`
        SELECT DISTINCT (CASE WHEN s.kind = 'SYNCED_BLOCK' THEN s.parent_id ELSE s.id END)::text AS a,
               r.target_id::text AS b
          FROM block_references r
          JOIN pages s ON s.id = r.page_id
          JOIN pages t ON t.id = r.target_id
          LEFT JOIN blocks b ON b.page_id = r.page_id AND b.id = r.block_id
         WHERE s.workspace_id = ${workspaceId}::uuid AND r.target_type = 'page'
           AND NOT (COALESCE(b.type, '') IN ('subpage', 'database', 'chart') AND t.parent_id = s.id)
        UNION
        SELECT l.from_row_id::text, l.to_row_id::text
          FROM relation_links l JOIN pages s ON s.id = l.from_row_id
         WHERE s.workspace_id = ${workspaceId}::uuid AND ${rows}`,
    ]);

    const byId = new Map(all.map((n) => [n.id, n]));
    const near = new Map<string, Set<string>>();
    const connect = (a: string, b: string) => {
      if (a === b || !byId.has(a) || !byId.has(b)) return;
      for (const [x, y] of [
        [a, b],
        [b, a],
      ] as const) {
        const set = near.get(x);
        if (set) set.add(y);
        else near.set(x, new Set([y]));
      }
    };
    for (const e of edges) connect(e.a, e.b);

    let chosen = all;
    if (query.page) {
      if (!byId.has(query.page)) throw notFound('Seite');
      chosen = neighbourhood(all, byId, near, query.page, query.depth, query.tree);
    }
    const total = chosen.length;
    if (total > GRAPH_MAX_NODES) {
      // Sortieren ist stabil: bei gleich vielen Verweisen bleiben die zuletzt bearbeiteten.
      // In der Umgebung einer Seite sind die nächsten schon vorn.
      if (!query.page)
        chosen = [...all].sort((a, b) => (near.get(b.id)?.size ?? 0) - (near.get(a.id)?.size ?? 0));
      chosen = chosen.slice(0, GRAPH_MAX_NODES);
    }

    const index = new Map(chosen.map((n, i) => [n.id, i]));
    const links: [number, number][] = [];
    chosen.forEach((n, i) => {
      for (const id of near.get(n.id) ?? []) {
        const j = index.get(id);
        if (j !== undefined && j > i) links.push([i, j]);
      }
    });
    return {
      total,
      links,
      nodes: chosen.map((n) => ({
        id: n.id,
        title: n.title,
        emoji: n.icon?.type === 'emoji' ? n.icon.value : null,
        kind: n.kind === 'PAGE' ? 'page' : n.kind === 'DATABASE' ? 'database' : 'row',
        scope: n.scope,
        parent: index.get(n.parent_id ?? '') ?? null,
      })),
    };
  }
}

/** Breitensuche ab einer Seite, auf Wunsch auch über die Hierarchie; nächste zuerst. */
function neighbourhood(
  all: Node[],
  byId: Map<string, Node>,
  near: Map<string, Set<string>>,
  start: string,
  depth: number,
  tree: boolean,
): Node[] {
  const children = new Map<string, string[]>();
  if (tree)
    for (const n of all) {
      if (!n.parent_id) continue;
      const list = children.get(n.parent_id);
      if (list) list.push(n.id);
      else children.set(n.parent_id, [n.id]);
    }
  const seen = new Set([start]);
  let ring = [start];
  for (let d = 0; d < depth && ring.length; d++) {
    const next: string[] = [];
    for (const id of ring) {
      const parent = tree ? byId.get(id)?.parent_id : null;
      for (const other of [
        ...(near.get(id) ?? []),
        ...(parent ? [parent] : []),
        ...(children.get(id) ?? []),
      ]) {
        if (seen.has(other) || !byId.has(other)) continue;
        seen.add(other);
        next.push(other);
      }
    }
    ring = next;
  }
  return [...seen].map((id) => byId.get(id)!);
}
