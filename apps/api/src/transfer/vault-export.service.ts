import { posix } from 'node:path';
import { Readable } from 'node:stream';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type File } from '@jotion/db';
import { type ExportOptions, pmToObsidian, writeFrontmatter } from '@jotion/editor/markdown';
import type { PmNode } from '@jotion/editor/projection';
import type { FileValue, PageIcon, PropertyDto, RowDto } from '@jotion/shared';
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import type { AuthUser } from '../common/request-context';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { toCsv } from './csv';
import { TransferService } from './transfer.service';

/** Notizen je Vault (Seiten, Datenbanken und Zeilen) */
const MAX_NOTES = 5000;
/** Zeilen in der Tabelle zum Anschauen; die CSV enthält immer alle */
const MAX_TABLE_ROWS = 1000;

interface Note {
  id: string;
  title: string;
  icon: PageIcon | null;
  kind: 'PAGE' | 'DATABASE' | 'DATABASE_ROW';
  parentId: string | null;
  createdAt: Date;
  lastEditedAt: Date;
  /** Pfad ohne Endung */
  path: string;
  content: PmNode[];
  /** Überschriften nach Block-ID, für Links auf Abschnitte */
  headings: Map<string, string>;
}
type Table = Awaited<ReturnType<TransferService['databaseTable']>>;
type Entry = [string, string | number | boolean | string[]];

/**
 * Export als Obsidian-Vault: je Seite und Datenbankzeile eine Notiz, Unterseiten im gleichnamigen
 * Ordner, Verweise als [[Wikilinks]], Eigenschaften im Frontmatter. Der Import liest das wieder ein.
 */
@Injectable()
export class VaultExportService {
  private readonly logger = new Logger('VaultExport');

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly files: FilesService,
    private readonly transfer: TransferService,
  ) {}

  /** Seite samt Unterseiten */
  async exportPage(user: AuthUser, pageId: string) {
    const { page } = await this.perms.requirePage(user.id, pageId);
    return this.build(
      user,
      page.workspaceId,
      page.title,
      Prisma.sql`p.path <@ (SELECT path FROM pages WHERE id = ${page.id}::uuid)`,
    );
  }

  /** Alles, was der Nutzer im Workspace sehen darf */
  async exportWorkspace(user: AuthUser, workspaceId: string) {
    await this.perms.requireMember(user.id, workspaceId);
    const ws = await this.prisma.client.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    return this.build(user, workspaceId, ws.name, Prisma.sql`TRUE`);
  }

  private async build(user: AuthUser, workspaceId: string, title: string, where: Prisma.Sql) {
    const english = user.locale === 'en';
    const attachments = english ? 'Attachments' : 'Anhänge';
    const rows = await this.prisma.client.$queryRaw<Omit<Note, 'path' | 'content' | 'headings'>[]>`
      SELECT p.id::text, p.title, p.icon, p.kind::text, p.parent_id::text AS "parentId",
             p.created_at AS "createdAt", p.last_edited_at AS "lastEditedAt"
        FROM pages p
       WHERE p.workspace_id = ${workspaceId}::uuid AND ${where} AND p.deleted_at IS NULL
         AND p.kind IN ('PAGE', 'DATABASE', 'DATABASE_ROW')
         AND NOT EXISTS (SELECT 1 FROM pages t WHERE t.kind = 'ROW_TEMPLATE' AND t.path @> p.path)
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY nlevel(p.path), p.position, p.id
       LIMIT ${MAX_NOTES + 1}`;
    const truncated = rows.length > MAX_NOTES;

    // Pfade: Unterseiten im Ordner der Elternseite; ist die nicht sichtbar, ganz oben
    const notes = new Map<string, Note>();
    const used = new Set([attachments.toLowerCase(), '_hinweis']);
    for (const r of rows.slice(0, MAX_NOTES)) {
      const parent = r.parentId ? notes.get(r.parentId) : undefined;
      const base = `${parent ? `${parent.path}/` : ''}${safeName(r.title) || untitled(english)}`;
      let path = base;
      for (let i = 2; used.has(path.toLowerCase()); i++) path = `${base} (${i})`;
      used.add(path.toLowerCase());
      notes.set(r.id, { ...r, path, content: [], headings: new Map() });
    }

    const tables = new Map<string, Table>();
    for (const n of notes.values())
      if (n.kind === 'DATABASE') tables.set(n.id, await this.transfer.databaseTable(user, n.id));
    const withDoc = await this.withContent([...notes.keys()]);
    const fileIds = new Set<string>();
    for (const n of notes.values()) {
      if (n.kind === 'DATABASE' || !withDoc.has(n.id)) continue;
      n.content = await this.transfer.docContent(n.id);
      scan(n.content, n.headings, fileIds);
    }
    for (const t of tables.values())
      for (const col of t.columns.filter((c) => c.type === 'files'))
        for (const { row } of t.rows)
          for (const f of (row.values[col.id] as FileValue[] | null) ?? [])
            if (f.type === 'file') fileIds.add(f.fileId);

    const media = await this.prisma.client.file.findMany({
      where: { id: { in: [...fileIds] }, workspaceId },
      orderBy: { id: 'asc' },
    });
    const mediaNames = new Map<string, string>();
    const usedNames = new Set<string>();
    for (const f of media) {
      const ext = posix.extname(f.originalName ?? '') || `.${f.storageKey.split('.').at(-1)}`;
      const stem =
        safeName(posix.basename(f.originalName ?? '', posix.extname(f.originalName ?? ''))) ||
        (english ? 'File' : 'Datei');
      let name = `${stem}${ext}`;
      for (let i = 2; usedNames.has(name.toLowerCase()); i++) name = `${stem} (${i})${ext}`;
      usedNames.add(name.toLowerCase());
      mediaNames.set(f.id, name);
    }

    const links = new Links(notes);
    const texts = new Map<string, string>();
    for (const n of notes.values()) {
      const table = tables.get(n.id);
      if (table) {
        const csv = [
          table.header,
          ...table.rows.map(({ row, cells }) => [
            cells[0]!,
            ...table.columns.map((c, i) =>
              c.type === 'files'
                ? fileCell(row.values[c.id], (id) => {
                    const name = mediaNames.get(id);
                    if (!name) return null;
                    const up = posix.relative(posix.dirname(n.path), `${attachments}/${name}`);
                    return encodeURI(up).replace(/,/g, '%2C');
                  })
                : cells[i + 1]!,
            ),
          ]),
        ];
        texts.set(`${n.path}.csv`, toCsv(csv));
        texts.set(`${n.path}.md`, this.frontmatter(n) + tableText(table, links, english));
        continue;
      }
      const parent = n.parentId ? tables.get(n.parentId) : undefined;
      const props = parent && n.kind === 'DATABASE_ROW' ? rowProps(parent, n.id) : null;
      const entries = props
        ? props.table.columns.flatMap((c, i): Entry[] => {
            const v = frontmatterValue(c, props.row, props.cells[i + 1]!, links, mediaNames);
            return v === null ? [] : [[c.name, v]];
          })
        : [];
      const o: ExportOptions = {
        obsidian: {
          page: (id, l) => links.to(id, l),
          media: (src, m) => {
            const id = FILE_URL.exec(src)?.[1];
            const name = id && mediaNames.get(id);
            if (!name) return null;
            const label = aliasText(m.label);
            return `${m.type === 'file' ? '' : '!'}[[${name}${label ? `|${label}` : ''}]]`;
          },
        },
      };
      texts.set(`${n.path}.md`, this.frontmatter(n, entries) + pmToObsidian(n.content, o));
    }
    texts.set(
      '.obsidian/app.json',
      `${JSON.stringify({ attachmentFolderPath: attachments, alwaysUpdateLinks: true }, null, 2)}\n`,
    );
    if (truncated)
      texts.set(
        '_Hinweis.md',
        english
          ? `This export contains the first ${MAX_NOTES} notes. Export single pages to get the rest.\n`
          : `Dieser Export enthält die ersten ${MAX_NOTES} Notizen. Den Rest bekommst du, indem du einzelne Seiten exportierst.\n`,
      );
    return {
      name: `${safeName(title) || untitled(english)}.zip`,
      stream: Readable.from(
        this.zip(texts, media, (f) => `${attachments}/${mediaNames.get(f.id)}`),
      ),
    };
  }

  /** ZIP stückweise erzeugen: Anhänge laufen durch, ohne im Speicher zu liegen */
  private async *zip(
    texts: Map<string, string>,
    media: File[],
    pathOf: (f: File) => string,
  ): AsyncGenerator<Buffer> {
    const ready: Buffer[] = [];
    const zip = new Zip((err, chunk) => {
      if (err) throw err;
      ready.push(Buffer.from(chunk));
    });
    for (const [path, text] of texts) {
      const entry = new ZipDeflate(path, { level: 6 });
      zip.add(entry);
      entry.push(strToU8(text), true);
      yield* ready.splice(0);
    }
    for (const f of media) {
      let source: Readable;
      try {
        source = await this.files.storage.get(f.storageKey);
      } catch (err) {
        this.logger.warn(`Datei ${f.id} fehlt im Speicher: ${(err as Error).message}`);
        continue;
      }
      const entry = new ZipPassThrough(pathOf(f));
      zip.add(entry);
      for await (const chunk of source) {
        entry.push(new Uint8Array(chunk as Buffer));
        yield* ready.splice(0);
      }
      entry.push(new Uint8Array(0), true);
      yield* ready.splice(0);
    }
    zip.end();
    yield* ready.splice(0);
  }

  private frontmatter(n: Note, props: Entry[] = []): string {
    const own: Entry[] = [];
    // Dateinamen dürfen nicht jedes Zeichen enthalten: der echte Titel steht dann hier
    if (n.title && posix.basename(n.path) !== n.title)
      own.push(['title', n.title], ['aliases', [n.title]]);
    if (n.icon?.type === 'emoji') own.push(['icon', n.icon.value]);
    own.push(['created', iso(n.createdAt)], ['updated', iso(n.lastEditedAt)]);
    const names = new Set(own.map(([k]) => k));
    return writeFrontmatter([
      ...own,
      ...props.map(([k, v]): Entry => [names.has(k.toLowerCase()) ? `${k}_` : k, v]),
    ]);
  }

  /** Seiten mit gespeichertem Inhalt (die meisten Zeilen haben keinen) */
  private async withContent(ids: string[]): Promise<Set<string>> {
    const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT page_id::text AS id FROM page_docs WHERE page_id = ANY(${ids}::uuid[])
      UNION
      SELECT page_id::text FROM page_doc_updates WHERE page_id = ANY(${ids}::uuid[])`;
    return new Set(rows.map((r) => r.id));
  }
}

/** Wikilinks: der Dateiname, solange er im Vault eindeutig ist, sonst der ganze Pfad */
class Links {
  private readonly count = new Map<string, number>();
  constructor(private readonly notes: Map<string, Note>) {
    for (const n of notes.values()) {
      const name = posix.basename(n.path).toLowerCase();
      this.count.set(name, (this.count.get(name) ?? 0) + 1);
    }
  }

  to(
    id: string,
    l: { alias?: string; blockId?: string | null; embed?: boolean } = {},
  ): string | null {
    const n = this.notes.get(id);
    if (!n) return null;
    const name = posix.basename(n.path);
    const target = this.count.get(name.toLowerCase()) === 1 ? name : n.path;
    const heading = l.blockId && n.headings.get(l.blockId);
    const text = aliasText(l.alias ?? (n.title || name));
    return `${l.embed ? '!' : ''}[[${target}${heading ? `#${heading}` : ''}${text !== target || heading ? `|${text}` : ''}]]`;
  }
}

const FILE_URL = /^\/api\/files\/([0-9a-f-]{36})/;
const iso = (d: Date) => d.toISOString().replace(/\.\d+Z$/, 'Z');
const untitled = (english: boolean) => (english ? 'Untitled' : 'Ohne Titel');
/** Klammern und Striche würden den Wikilink beenden */
const aliasText = (s: string) => s.replace(/[[\]|\n]+/g, ' ').trim();

/** Name, den Windows, macOS und Obsidians Links vertragen */
export const safeName = (s: string) =>
  s
    .replace(/[\\/:*?"<>|#^[\]]|\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+/, '')
    .slice(0, 80)
    .replace(/[. ]+$/, '');

function scan(nodes: PmNode[], headings: Map<string, string>, files: Set<string>) {
  for (const n of nodes) {
    const file = typeof n.attrs?.src === 'string' ? FILE_URL.exec(n.attrs.src)?.[1] : undefined;
    if (file) files.add(file);
    if (n.type === 'heading' && typeof n.attrs?.id === 'string') {
      const text = aliasText(plain(n).replace(/[#^]/g, ' '));
      if (text) headings.set(n.attrs.id, text);
    }
    scan(n.content ?? [], headings, files);
  }
}
const plain = (n: PmNode): string =>
  n.type === 'text' ? (n.text ?? '') : (n.content ?? []).map(plain).join('');

function rowProps(table: Table, id: string) {
  const hit = table.rows.find((r) => r.row.id === id);
  return hit ? { ...hit, table } : null;
}

const fileCell = (value: unknown, path: (id: string) => string | null) =>
  ((value as FileValue[] | null) ?? [])
    .map((f) => (f.type === 'external' ? f.url : path(f.fileId)))
    .filter(Boolean)
    .join(', ');

function frontmatterValue(
  p: PropertyDto,
  row: RowDto,
  cell: string,
  links: Links,
  media: Map<string, string>,
): Entry[1] | null {
  const v = row.values[p.id];
  if (p.type === 'checkbox') return !!v;
  if (cell === '') return null;
  switch (p.type) {
    case 'number':
      return typeof v === 'number' ? v : cell;
    case 'multi_select':
    case 'person':
      return cell.split(', ');
    case 'relation':
      return (v as string[]).map((id) => links.to(id) ?? row.refs?.[id]?.title ?? id);
    case 'files':
      return (v as FileValue[]).map((f) => {
        const name = f.type === 'file' ? media.get(f.fileId) : null;
        return f.type === 'external' ? f.url : name ? `[[${name}]]` : f.name;
      });
    default:
      return cell;
  }
}

/** Datenbank zum Anschauen: Tabelle, deren erste Spalte die Zeilen verlinkt */
function tableText(table: Table, links: Links, english: boolean): string {
  const esc = (s: string) => s.replace(/\s*\n\s*/g, ' ').replace(/(?<!\\)\|/g, '\\|');
  const line = (cells: string[]) => `| ${cells.map(esc).join(' | ')} |`;
  const rest = table.rows.length - MAX_TABLE_ROWS;
  return [
    line(table.header),
    `|${' --- |'.repeat(table.header.length)}`,
    ...table.rows
      .slice(0, MAX_TABLE_ROWS)
      .map(({ row, cells }) => line([links.to(row.id) ?? cells[0]!, ...cells.slice(1)])),
    ...(rest > 0
      ? [
          '',
          english
            ? `${rest} more rows are in the CSV file.`
            : `${rest} weitere Zeilen stehen in der CSV-Datei.`,
        ]
      : []),
    '',
  ].join('\n');
}
