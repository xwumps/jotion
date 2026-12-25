import { randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import { Readable } from 'node:stream';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Page } from '@jotion/db';
import { boardToPm } from '@jotion/editor/board';
import { markdownToPm, pmToHtml, pmToMarkdown, type WikiLink } from '@jotion/editor/markdown';
import { appendPmContent, docToJson, projectDoc, type PmNode } from '@jotion/editor/projection';
import {
  OPTION_COLORS,
  type ComputedItem,
  type DatabaseDto,
  type NumberFormat,
  type PropertyDto,
  type RowDto,
  type FileValue,
  STATUS_GROUPS,
} from '@jotion/shared';
import { strFromU8, unzipSync, zipSync, type Zippable } from 'fflate';
import * as Y from 'yjs';
import type { ServerEnv } from '@jotion/shared/env';
import { CollabService } from '../collab/collab.service';
import { DocStore } from '../collab/doc-store';
import { AppError } from '../common/errors';
import { SERVER_ENV } from '../config/config.module';
import type { AuthUser } from '../common/request-context';
import { DatabasesService } from '../databases/databases.service';
import { RowsService } from '../databases/rows.service';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { PermissionService } from '../permissions/permission.service';
import { parseCsv, toCsv } from './csv';
import { isVaultJunk, noteText, Vault, type VaultNote } from './vault-import';

/** Grenzen gegen ZIP-Bomben und übergroße Importe */
const MAX_ENTRIES = 5000;
const MAX_UNZIPPED = 500 * 1024 * 1024;
const MAX_PAGES = 2000;
const MAX_CSV_ROWS = 10_000;
const MAX_EXPORT_PAGES = 1000;

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|svg)$/i;
/** Notion hängt an Datei- und Ordnernamen eine 32-stellige ID an */
const NOTION_ID = /\s+[0-9a-f]{32}$/i;
const stripId = (name: string) => name.replace(NOTION_ID, '').trim();

export interface ImportResultDto {
  rootIds: string[];
  pages: number;
  databases: number;
  rows: number;
  images: number;
  warnings: string[];
}

interface ImportCtx {
  user: AuthUser;
  workspaceId: string;
  scope: 'TEAM' | 'PRIVATE';
  files: Map<string, Uint8Array>;
  result: ImportResultDto;
  /** Pfad (ohne Endung) → angelegte Seite, für Links zwischen Dateien */
  pageByPath: Map<string, string>;
  /** Bildpfad im ZIP → URL nach dem Hochladen */
  imageUrls: Map<string, string | null>;
  /** Dateipfad im ZIP → hochgeladene Datei (Datei-Spalten) */
  fileRefs: Map<string, { fileId: string; name: string } | null>;
  /** Inline-Datenbanken dieses Imports: Link im Text wird zum Datenbank-Block */
  inlineDbs: Set<string>;
  /** Notion-ID einer Zeilen-Seite → angelegte Zeile (für Relationen) */
  rowByNotionId: Map<string, { dbId: string; rowId: string }>;
  /** Relations-Spalten, die erst nach allen Datenbanken aufgelöst werden */
  relations: PendingRelation[];
  /** Mitglieder nach Name oder E-Mail (klein geschrieben), mehrdeutige Namen fehlen */
  members?: Map<string, string>;
  /** Gesetzt, wenn die Dateien ein Obsidian-Vault sind */
  vault: Vault | null;
  /** Inhalte, die erst nach allen Seiten geschrieben werden (Links zwischen Dateien) */
  pending: (() => Promise<void>)[];
}

interface PendingRelation {
  dbId: string;
  /** Zunächst als Text angelegte Spalte (bleibt, wenn nichts aufgelöst werden kann) */
  textPropId: string;
  name: string;
  cells: { rowId: string; ids: string[] }[];
}

type ColumnType =
  | 'text'
  | 'number'
  | 'checkbox'
  | 'date'
  | 'url'
  | 'email'
  | 'select'
  | 'multi_select'
  | 'status'
  | 'files'
  | 'person';

type TreeNode = {
  key: string;
  md?: string;
  csv?: string;
  children: TreeNode[];
  /** Vault: Ordner, dessen Seite dieser Knoten ist (Ordnernotiz oder Ordner ohne Notiz) */
  folder?: string;
};
/** Vault: ab so vielen Einträgen ganz oben kommen sie unter eine gemeinsame Seite */
const MAX_VAULT_ROOTS = 20;

const TRUE_WORDS = new Set(['yes', 'ja', 'true', 'wahr', 'x', '✓', '✔', '1']);
const FALSE_WORDS = new Set(['no', 'nein', 'false', 'falsch', '', '0']);
const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const MONATE = [
  'januar',
  'februar',
  'märz',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'dezember',
];
const monthIndex = (name: string) => {
  const n = name.toLowerCase().replace(/^maerz$/, 'märz');
  const i = MONTHS.indexOf(n);
  return i >= 0 ? i : MONATE.indexOf(n);
};

/**
 * Datum aus ISO, deutschem Format oder Notion-Export ("November 9, 2026 3:00 PM",
 * deutsch "9. November 2026 15:00")
 */
/** Ortszeit (Wanduhr) in einer Zeitzone als UTC-Zeitpunkt. */
export function wallTimeToIso(date: string, h: number, min: number, timeZone: string): string {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const wall = Date.UTC(y, mo - 1, d, h, min);
  const offset = (t: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
      })
        .formatToParts(new Date(t))
        .map((x) => [x.type, Number(x.value)]),
    ) as Record<string, number>;
    return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!) - t;
  };
  let t = wall - offset(wall);
  t = wall - offset(t);
  return new Date(t).toISOString();
}

/**
 * Datum aus CSV/Notion lesen. Uhrzeiten ohne Zeitzone gelten als Ortszeit in `timeZone` (Notion
 * exportiert Ortszeit), ein Zusatz wie "(GMT+1)" oder ein ISO-Versatz hat Vorrang.
 */
export function parseDate(
  raw: string,
  timeZone = 'UTC',
): { start: string; hasTime: boolean } | null {
  const trimmed = raw.trim().split(/\s+→\s+/)[0]!;
  const gmt = /\((?:GMT|UTC)\s*([+-])(\d{1,2})(?::?(\d{2}))?\)\s*$/i.exec(trimmed);
  const v = trimmed.replace(/\s*\(.*\)$/, '');
  const at = (date: string, h: number, min: number) => {
    if (gmt) {
      const off = (gmt[1] === '-' ? -1 : 1) * (Number(gmt[2]) * 60 + Number(gmt[3] ?? 0));
      const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
      const t = Date.UTC(y, mo - 1, d, h, min) - off * 60_000;
      return Number.isNaN(t) ? null : { start: new Date(t).toISOString(), hasTime: true };
    }
    const iso = wallTimeToIso(date, h, min, timeZone);
    return iso.startsWith('Invalid') ? null : { start: iso, hasTime: true };
  };
  let m =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?/.exec(
      v,
    );
  if (m) {
    if (!m[4]) return { start: `${m[1]}-${m[2]}-${m[3]}`, hasTime: false };
    if (m[6]) {
      const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00${m[6]}`);
      return Number.isNaN(d.getTime()) ? null : { start: d.toISOString(), hasTime: true };
    }
    if (Number(m[4]) > 23 || Number(m[5]) > 59) return null;
    return at(`${m[1]}-${m[2]}-${m[3]}`, Number(m[4]), Number(m[5]));
  }
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?$/.exec(v);
  if (m) {
    const date = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
    if (!m[4]) return { start: date, hasTime: false };
    return at(date, Number(m[4]), Number(m[5]));
  }
  m = /^(\d{1,2})\.\s*([A-Za-zÄäÖöÜü]+)\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?:\s*Uhr)?)?$/.exec(v);
  if (m) {
    const mon = monthIndex(m[2]!);
    if (mon < 0) return null;
    const date = `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
    if (!m[4]) return { start: date, hasTime: false };
    return at(date, Number(m[4]), Number(m[5]));
  }
  m = /^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?$/i.exec(v);
  if (m) {
    const mon = MONTHS.indexOf(m[1]!.toLowerCase());
    if (mon < 0) return null;
    const date = `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
    if (!m[4]) return { start: date, hasTime: false };
    let h = Number(m[4]) % 12;
    if (m[6]?.toUpperCase() === 'PM') h += 12;
    else if (!m[6]) h = Number(m[4]);
    return at(date, h, Number(m[5]));
  }
  return null;
}

/**
 * Zahl aus CSV-Text, auch formatiert wie im Notion-Export ("$1,234.50", "12%", "1.234,56 €").
 * Führende Nullen ("01234", Postleitzahlen) und Telefonnummern bleiben Text.
 */
export function parseNumber(raw: string): { value: number; format: NumberFormat | null } | null {
  let v = raw.replace(/[\s\u00a0\u202f]/g, '');
  if (!v) return null;
  let format: NumberFormat | null = null;
  const cur = /^(-?)(€|\$|EUR|USD)(.+)$/i.exec(v) ?? /^(-?)(.+?)(€|\$|EUR|USD)$/i.exec(v);
  if (cur) {
    const sym = (/^(€|\$|EUR|USD)$/i.test(cur[2]!) ? cur[2]! : cur[3]!).toUpperCase();
    format = sym === '€' || sym === 'EUR' ? 'euro' : 'dollar';
    v = cur[1]! + (/^(€|\$|EUR|USD)$/i.test(cur[2]!) ? cur[3]! : cur[2]!);
  } else if (v.endsWith('%')) {
    format = 'percent';
    v = v.slice(0, -1);
  }
  if (!/^-?\d[\d.,]*$/.test(v) || /[.,]$/.test(v)) return null;
  const digits = v.replace(/^-/, '');
  if (/^0\d/.test(digits) && !/[.,]/.test(digits)) return null;
  const lastDot = v.lastIndexOf('.');
  const lastComma = v.lastIndexOf(',');
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    // Beide Trenner: der letzte ist das Dezimalzeichen
    const dec = lastDot > lastComma ? '.' : ',';
    const thousands = dec === '.' ? ',' : '.';
    const [int, frac] = [v.slice(0, v.lastIndexOf(dec)), v.slice(v.lastIndexOf(dec) + 1)];
    if (!new RegExp(`^-?\\d{1,3}(\\${thousands}\\d{3})*$`).test(int)) return null;
    normalized = `${int.split(thousands).join('')}.${frac}`;
  } else if (lastComma >= 0) {
    // "1,234" und "1,234,567": Tausender (Notion exportiert englisch), sonst Dezimalkomma
    normalized = /^-?\d{1,3}(,\d{3})+$/.test(v) ? v.replace(/,/g, '') : v.replace(',', '.');
    if ((normalized.match(/\./g) ?? []).length > 1) return null;
  } else if (lastDot >= 0) {
    normalized = /^-?\d{1,3}(\.\d{3}){2,}$/.test(v) ? v.replace(/\./g, '') : v;
    if ((normalized.match(/\./g) ?? []).length > 1) return null;
  } else normalized = v;
  const value = Number(normalized);
  return Number.isFinite(value) ? { value, format } : null;
}

/** Zeitraum aus Notion ("November 9, 2026 → November 12, 2026"): Start und Ende */
export function parseDateRange(
  raw: string,
  timeZone = 'UTC',
): { start: string; end: string | null; hasTime: boolean } | null {
  const [a, b] = raw.split(/\s+→\s+/);
  const start = parseDate(a ?? '', timeZone);
  if (!start) return null;
  const end = b ? parseDate(b, timeZone) : null;
  return { start: start.start, end: end?.start ?? null, hasTime: start.hasTime };
}

/** Spaltentyp aus den Werten ableiten (leere Werte zählen nicht) */
const STATUS_COLUMN = /^(status|stand|zustand|fortschritt)$/i;
const STATUS_COLORS = { todo: 'gray', in_progress: 'blue', complete: 'green' } as const;

/** Gruppe eines Notion-Status nach seinem Namen (Deutsch und Englisch), sonst "Zu erledigen". */
export function statusGroup(name: string): 'todo' | 'in_progress' | 'complete' {
  const n = name.trim().toLowerCase();
  if (
    /^(done|complete(d)?|finished|submitted|erledigt|fertig|abgeschlossen|abgegeben|archiviert|archived|closed)$/.test(
      n,
    )
  )
    return 'complete';
  if (/(progress|doing|in arbeit|in bearbeitung|läuft|review|prüfung|testing|blocked)/.test(n))
    return 'in_progress';
  return 'todo';
}

const PARENT_ITEM = /^(parent item|übergeordnetes element)$/i;
const SUB_ITEMS = /^(sub-items?|unterelemente)$/i;

/** 32-stellige Notion-ID am Ende eines Datei- oder Seitennamens (als Gruppe) */
const NOTION_ROW_ID = /(?:^|[\s-])([0-9a-f]{32})$/i;

/**
 * IDs einer Notion-Relationszelle: "Titel (https://www.notion.so/Titel-<id>)", mehrere durch
 * Komma getrennt, oder relative Pfade "Titel%20<id>.md". null, wenn die Zelle anders aussieht.
 */
export function notionRelationIds(cell: string): string[] | null {
  const ids: string[] = [];
  let rest = cell.replace(
    /\(https?:\/\/(?:www\.)?notion\.so\/[^\s()]*?([0-9a-f]{32})(?:\?[^\s()]*)?\)/gi,
    (_m, id: string) => {
      ids.push(id.toLowerCase());
      return '';
    },
  );
  if (!ids.length) {
    for (const part of cell.split(/,\s*/)) {
      let p: string;
      try {
        p = decodeURIComponent(part.trim());
      } catch {
        return null;
      }
      const m = /([0-9a-f]{32})\.md$/i.exec(p);
      if (!m) return null;
      ids.push(m[1]!.toLowerCase());
    }
    rest = '';
  }
  // Übrig bleiben dürfen nur die Titel; keine weiteren Links
  if (!ids.length || /https?:\/\//i.test(rest)) return null;
  return ids;
}

export function inferColumn(values: string[]): ColumnType {
  const vals = values.map((v) => v.trim()).filter(Boolean);
  if (!vals.length) return 'text';
  if (vals.every((v) => parseNumber(v))) return 'number';
  if (
    values.every(
      (v) => TRUE_WORDS.has(v.trim().toLowerCase()) || FALSE_WORDS.has(v.trim().toLowerCase()),
    )
  )
    return 'checkbox';
  if (vals.every((v) => parseDate(v))) return 'date';
  if (vals.every((v) => /^https?:\/\/\S+$/i.test(v))) return 'url';
  if (vals.every((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))) return 'email';
  const parts = vals.flatMap((v) => v.split(/,\s*/));
  const distinct = new Set(vals);
  const distinctParts = new Set(parts);
  if (
    vals.some((v) => v.includes(', ')) &&
    distinctParts.size <= 40 &&
    distinctParts.size < parts.length
  )
    return 'multi_select';
  if (
    distinct.size <= 30 &&
    vals.every((v) => v.length <= 60) &&
    (distinct.size <= 8 || distinct.size * 2 <= vals.length)
  )
    return 'select';
  return 'text';
}

@Injectable()
export class TransferService {
  private readonly logger = new Logger('Transfer');

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly pages: PagesService,
    private readonly databases: DatabasesService,
    private readonly rows: RowsService,
    private readonly files: FilesService,
    private readonly store: DocStore,
    private readonly collab: CollabService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  /** Zeitzone für Uhrzeiten ohne Angabe (Notion exportiert Ortszeit). */
  private get timeZone(): string {
    return this.env.JOTION_TIMEZONE;
  }

  // ---------------------------------------------------------------- Import

  async import(
    user: AuthUser,
    workspaceId: string,
    fileName: string,
    data: Buffer,
    opts: { scope: 'TEAM' | 'PRIVATE'; parentId: string | null },
  ): Promise<ImportResultDto> {
    await this.perms.requireMember(user.id, workspaceId);
    if (opts.parentId) {
      const { page } = await this.perms.requireEditablePage(user.id, opts.parentId);
      if (page.workspaceId !== workspaceId) throw new AppError('not_found', 'Seite nicht gefunden');
    }
    const ctx: ImportCtx = {
      user,
      workspaceId,
      scope: opts.scope,
      files: new Map(),
      result: { rootIds: [], pages: 0, databases: 0, rows: 0, images: 0, warnings: [] },
      pageByPath: new Map(),
      imageUrls: new Map(),
      fileRefs: new Map(),
      inlineDbs: new Set(),
      rowByNotionId: new Map(),
      relations: [],
      vault: null,
      pending: [],
    };
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.zip')) this.unzip(data, ctx);
    else if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt'))
      ctx.files.set(posix.basename(fileName).replace(/\.(markdown|txt)$/i, '.md'), data);
    else if (lower.endsWith('.csv')) ctx.files.set(posix.basename(fileName), data);
    else
      throw new AppError(
        'unsupported_media_type',
        'Unterstützt: .md, .csv und .zip (Notion-Export, Obsidian-Vault)',
      );

    const paths = [...ctx.files.keys()];
    if (paths.some((p) => /\.html?$/i.test(p)) && !paths.some((p) => /\.md$/i.test(p)))
      throw new AppError(
        'validation_failed',
        'Das ist ein HTML-Export. Bitte in Notion beim Exportieren "Markdown & CSV" wählen.',
      );
    ctx.vault = Vault.detect(ctx.files);
    const tree = this.buildTree(ctx.files, !!ctx.vault);
    if (!tree.roots.length)
      throw new AppError('validation_failed', 'Keine Markdown- oder CSV-Dateien gefunden');
    if (ctx.vault && tree.roots.length > MAX_VAULT_ROOTS) {
      const name = posix.basename(fileName).replace(/\.zip$/i, '') || 'Vault';
      tree.roots = [{ key: `/${name}`, children: tree.roots }];
    }
    for (const node of tree.roots) {
      const id = await this.importNode(ctx, tree, node, opts.parentId);
      if (id) ctx.result.rootIds.push(id);
    }
    await this.resolveRelations(ctx);
    // Inhalte erst nach allen Seiten schreiben, damit Links zwischen Dateien aufgelöst werden
    for (const job of ctx.pending) await job();
    if (ctx.vault) ctx.result.warnings.push(...ctx.vault.leftovers());
    this.collab.revalidate();
    return ctx.result;
  }

  private unzip(data: Buffer, ctx: ImportCtx) {
    let entries = 0;
    let total = 0;
    let all: Record<string, Uint8Array>;
    try {
      all = unzipSync(new Uint8Array(data), {
        filter: (f) => {
          // Einstellungen und Plugins eines Vaults zählen nicht mit
          if (isVaultJunk(f.name)) {
            ctx.files.set('.obsidian', new Uint8Array());
            return false;
          }
          entries++;
          total += f.originalSize;
          if (entries > MAX_ENTRIES || total > MAX_UNZIPPED)
            throw new AppError('payload_too_large', 'ZIP enthält zu viele oder zu große Dateien');
          return !f.name.endsWith('/') && !/(^|\/)(__MACOSX|\.DS_Store)/.test(f.name);
        },
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('validation_failed', 'Die ZIP-Datei ist beschädigt');
    }
    // Notion verpackt den Export teils doppelt (ZIP im ZIP)
    const inner = Object.entries(all).filter(([n]) => n.toLowerCase().endsWith('.zip'));
    if (inner.length && Object.keys(all).every((n) => n.toLowerCase().endsWith('.zip'))) {
      for (const [, z] of inner) this.unzip(Buffer.from(z), ctx);
      return;
    }
    // Gemeinsamen obersten Ordner entfernen
    const names = Object.keys(all);
    const top = names[0]?.split('/')[0];
    const strip = top && names.every((n) => n.startsWith(`${top}/`)) ? top.length + 1 : 0;
    for (const [name, content] of Object.entries(all)) {
      const clean = posix.normalize(zipEntryName(name).slice(strip));
      if (clean.startsWith('..') || posix.isAbsolute(clean)) continue;
      ctx.files.set(clean, content);
    }
  }

  /** Knoten: Markdown-Seite oder CSV-Datenbank; Kinder liegen im gleichnamigen Ordner. */
  private buildTree(files: Map<string, Uint8Array>, vault = false) {
    type Node = TreeNode;
    const nodes = new Map<string, Node>();
    for (const path of files.keys()) {
      const m = /^(.*)\.(md|csv)$/i.exec(path);
      if (!m) continue;
      let key = m[1]!;
      const isCsv = m[2]!.toLowerCase() === 'csv';
      // Notion: "Titel <id>_all.csv" enthält alle Zeilen, "Titel <id>.csv" nur die Ansicht
      if (isCsv && key.endsWith('_all')) key = key.slice(0, -4);
      const n = nodes.get(key) ?? { key, children: [] };
      if (isCsv) {
        if (!n.csv || m[1]!.endsWith('_all')) n.csv = path;
      } else n.md = path;
      nodes.set(key, n);
    }
    if (vault) addFolders(nodes);
    // Neuere Notion-Exporte nennen den Ordner der Kinder ohne ID ("Titel/" neben "Titel <id>.md")
    const byFolder = new Map<string, Node>();
    for (const n of nodes.values()) {
      const folder = posix.join(posix.dirname(n.key), stripId(posix.basename(n.key)));
      if (folder !== n.key && !byFolder.has(folder)) byFolder.set(folder, n);
    }
    const sorted = [...new Set(nodes.values())].sort((a, b) =>
      a.key.localeCompare(b.key, undefined, { numeric: vault }),
    );
    // Notion exportiert einzelne Seiten ("ExportBlock") flach: alles ohne Ordner nebeneinander.
    // Dann ergibt sich der Baum aus Inhalt und Links statt aus den Ordnern.
    const flat = !vault && sorted.length > 1 && ![...files.keys()].some((p) => p.includes('/'));
    const parentOf = flat ? flatParents(sorted, nodes, files) : new Map<Node, Node>();
    const roots: Node[] = [];
    for (const n of sorted) {
      const dir = posix.dirname(n.folder ?? n.key);
      const parent = flat
        ? parentOf.get(n)
        : dir === '.'
          ? undefined
          : (nodes.get(dir) ?? byFolder.get(dir));
      if (parent && parent !== n) parent.children.push(n);
      else roots.push(n);
    }
    return { roots, nodes };
  }

  private async importNode(
    ctx: ImportCtx,
    tree: ReturnType<TransferService['buildTree']>,
    node: TreeNode,
    parentId: string | null,
    inline = false,
  ): Promise<string | null> {
    if (ctx.result.pages + ctx.result.databases >= MAX_PAGES) {
      if (!ctx.result.warnings.includes('limit'))
        ctx.result.warnings.push(`Höchstens ${MAX_PAGES} Seiten je Import, Rest übersprungen`);
      return null;
    }
    const name = stripId(posix.basename(node.key));
    const note = ctx.vault && node.md ? ctx.vault.note(node.md) : null;
    if (node.csv) {
      const title = (note?.title ?? name).slice(0, 2000);
      const db = await this.importCsv(ctx, tree, node, title, parentId, inline);
      ctx.pageByPath.set(node.key, db);
      if (note) ctx.pending.push(() => this.applyNoteMeta(db, note));
      return db;
    }
    if (ctx.vault) return this.importNote(ctx, tree, node, note, name, parentId);
    const md = strFromU8(ctx.files.get(node.md!)!);
    const first = markdownToPm(md, { titleFromHeading: true });
    const page = await this.pages.create(ctx.user, ctx.workspaceId, {
      title: (first.title ?? name).slice(0, 2000),
      ...(parentId ? { parentId } : { scope: ctx.scope }),
      insertBlock: false,
    });
    ctx.result.pages++;
    ctx.pageByPath.set(node.key, page.id);
    // Notion: Datenbanken, auf die der Seitentext verlinkt, sind in die Seite eingebettet
    const linked = linkTargets(md, node.md!);
    const children: { id: string; inline: boolean }[] = [];
    for (const child of node.children) {
      const inline = !!child.csv && linked.has(child.key);
      const id = await this.importNode(ctx, tree, child, page.id, inline);
      if (id) children.push({ id, inline });
    }
    ctx.pending.push(async () => {
      const content = embedDatabases(await this.markdownContent(ctx, md, node.md!), ctx);
      // Unterseiten, auf die der Text nicht verlinkt, als Blöcke anhängen
      const text = JSON.stringify(content);
      for (const c of children)
        if (!text.includes(c.id))
          content.push(
            c.inline
              ? { type: 'database', attrs: { databaseId: c.id } }
              : { type: 'subpage', attrs: { pageId: c.id } },
          );
      await this.writeDoc(page.id, content);
    });
    return page.id;
  }

  // ---------------------------------------------------------------- Obsidian-Vault

  /** Notiz oder Ordner eines Vaults als Seite; Ordner ohne Notiz zeigen nur ihre Unterseiten. */
  private async importNote(
    ctx: ImportCtx,
    tree: ReturnType<TransferService['buildTree']>,
    node: TreeNode,
    note: VaultNote | null,
    name: string,
    parentId: string | null,
  ): Promise<string> {
    const page = await this.pages.create(ctx.user, ctx.workspaceId, {
      title: (note?.title ?? name).slice(0, 2000),
      ...(parentId ? { parentId } : { scope: ctx.scope }),
      insertBlock: false,
    });
    ctx.result.pages++;
    if (node.md) ctx.pageByPath.set(node.md.replace(/\.md$/i, ''), page.id);
    const children: { id: string; inline: boolean }[] = [];
    for (const child of node.children) {
      const inline = !!child.csv && !!note?.embeds.has(child.key);
      const id = await this.importNode(ctx, tree, child, page.id, inline);
      if (id) children.push({ id, inline });
    }
    ctx.pending.push(async () => {
      const content = note ? await this.noteContent(ctx, note) : [];
      // Zeilen, die nur aus dem Verweis auf eine Unterseite bestehen, werden ihr Block
      const open = new Map(children.map((c) => [c.id, c]));
      content.forEach((n, i) => {
        const target = n.content?.length === 1 ? n.content[0]!.attrs?.targetId : undefined;
        if (n.type !== 'paragraph' || typeof target !== 'string' || !open.get(target)) return;
        if (open.get(target)!.inline) return;
        open.delete(target);
        content[i] = { type: 'subpage', attrs: { pageId: target } };
      });
      const text = JSON.stringify(content);
      for (const c of children)
        if (!text.includes(c.id))
          content.push(
            c.inline
              ? { type: 'database', attrs: { databaseId: c.id } }
              : { type: 'subpage', attrs: { pageId: c.id } },
          );
      await this.writeDoc(page.id, content);
      if (note) await this.applyNoteMeta(page.id, note);
    });
    return page.id;
  }

  /** Symbol und Zeitstempel aus dem Frontmatter */
  private async applyNoteMeta(pageId: string, note: VaultNote) {
    if (!note.icon && !note.created && !note.updated) return;
    await this.prisma.client.page.update({
      where: { id: pageId },
      data: {
        ...(note.icon ? { icon: { type: 'emoji', value: note.icon } } : {}),
        ...(note.created ? { createdAt: note.created } : {}),
        ...(note.updated ? { lastEditedAt: note.updated } : {}),
      },
    });
  }

  /**
   * Inhalt einer Notiz mit aufgelösten Verweisen und Anhängen. `known`: Eigenschaften, die schon
   * als Spalten der Datenbank übernommen sind.
   */
  private async noteContent(
    ctx: ImportCtx,
    note: VaultNote,
    known?: Set<string>,
  ): Promise<PmNode[]> {
    const vault = ctx.vault!;
    for (const path of note.files) await this.uploadVaultFile(ctx, path);
    const placed = new Set<string>();
    const wiki = (link: WikiLink): PmNode | null => {
      const path = link.target ? vault.resolve(link.target, note.path) : note.path;
      if (!path) return null;
      const key = path.replace(/\.(md|csv)$/i, '');
      if (key === path) {
        const f = vault.uploads.get(path);
        if (!f) return null;
        // Zahl hinter dem Strich ist in Obsidian die Bildbreite
        const label = link.alias
          ?.split('|')
          .filter((x) => !/^\d+(x\d+)?$/.test(x.trim()))
          .join('|');
        const { name, size, mime } = f;
        return {
          type: f.kind,
          attrs: { src: f.url, name, size, mime, ...(label ? { caption: label } : {}) },
        };
      }
      const id = ctx.pageByPath.get(key);
      if (!id) return null;
      if (link.embed && !link.anchor && !placed.has(id)) {
        placed.add(id);
        return ctx.inlineDbs.has(id)
          ? { type: 'database', attrs: { databaseId: id } }
          : { type: 'pageLink', attrs: { pageId: id } };
      }
      if (!link.alias && !link.anchor)
        return { type: 'mention', attrs: { kind: 'page', targetId: id } };
      const block = link.anchor ? vault.anchor(path, link.anchor) : null;
      return {
        type: 'text',
        text: link.alias ?? (link.target ? `${link.target} › ${link.anchor}` : link.anchor!),
        marks: [
          {
            type: 'link',
            attrs: { href: `/w/${ctx.workspaceId}/p/${id}${block ? `#${block}` : ''}` },
          },
        ],
      };
    };
    const { content } = markdownToPm(note.body, {
      obsidian: { wiki },
      resolveImage: (src) => {
        if (/^https?:/i.test(src)) return src;
        const path = vault.resolveHref(src, note.path);
        return (path && vault.uploads.get(path)?.url) ?? null;
      },
      resolveLink: (href) => {
        const path = vault.resolveHref(href, note.path);
        if (!path) return href;
        const file = vault.uploads.get(path);
        if (file) return file.url;
        const id = ctx.pageByPath.get(path.replace(/\.(md|csv)$/i, ''));
        if (!id) return href;
        const anchor = /#(.+)$/.exec(href)?.[1];
        const block = anchor ? vault.anchor(path, decode(anchor)) : null;
        return `/w/${ctx.workspaceId}/p/${id}${block ? `#${block}` : ''}`;
      },
    });
    return [...noteText(note, known), ...vault.assignAnchors(note, content)];
  }

  private async uploadVaultFile(ctx: ImportCtx, path: string) {
    const { uploads } = ctx.vault!;
    if (uploads.has(path)) return;
    const name = posix.basename(path);
    try {
      const f = await this.files.uploadAny(
        ctx.user,
        ctx.workspaceId,
        Readable.from([Buffer.from(ctx.files.get(path)!)]),
        name,
      );
      uploads.set(path, { ...f, name });
      if (f.kind === 'image') ctx.result.images++;
    } catch (err) {
      uploads.set(path, null);
      ctx.result.warnings.push(`Datei ${name} übersprungen: ${(err as Error).message}`);
    }
  }

  /** Markdown einer Datei mit aufgelösten Bildern und Links auf andere importierte Seiten */
  private async markdownContent(ctx: ImportCtx, md: string, path: string): Promise<PmNode[]> {
    const dir = posix.dirname(path);
    const resolve = (src: string) => {
      if (/^[a-z]+:/i.test(src) || src.startsWith('/')) return null;
      try {
        return posix.normalize(posix.join(dir, decodeURIComponent(src).normalize('NFC')));
      } catch {
        return null;
      }
    };
    // Bilder vorab hochladen (einmal je Datei)
    const wanted = new Set<string>();
    markdownToPm(md, {
      resolveImage: (src) => {
        const p = resolve(src);
        if (p && ctx.files.has(p) && IMAGE_EXT.test(p)) wanted.add(p);
        return null;
      },
    });
    for (const p of wanted) {
      if (ctx.imageUrls.has(p)) continue;
      try {
        const f = await this.files.uploadImage(
          ctx.user,
          ctx.workspaceId,
          Buffer.from(ctx.files.get(p)!),
          posix.basename(p),
        );
        ctx.imageUrls.set(p, f.url);
        ctx.result.images++;
      } catch (err) {
        ctx.imageUrls.set(p, null);
        ctx.result.warnings.push(
          `Bild ${posix.basename(p)} übersprungen: ${(err as Error).message}`,
        );
      }
    }
    return markdownToPm(md, {
      titleFromHeading: true,
      resolveImage: (src) => {
        const p = resolve(src);
        if (p) return ctx.imageUrls.get(p) ?? null;
        return /^https?:/i.test(src) ? src : null;
      },
      resolveLink: (href) => {
        const p = resolve(href);
        const target = p ? ctx.pageByPath.get(p.replace(/\.(md|csv)$/i, '')) : undefined;
        if (target) return `/w/${ctx.workspaceId}/p/${target}`;
        return href;
      },
    }).content;
  }

  /**
   * Relations-Spalten aus Notion: Ziel ist die Datenbank, in der die verlinkten Zeilen gelandet
   * sind. Aufgelöste Spalten werden zur Relation, sonst bleibt der Text.
   */
  private async resolveRelations(ctx: ImportCtx) {
    // Notion-Unterelemente: "Parent item" und "Sub-items" werden eine zweiseitige Selbst-Relation
    const skip = new Set<PendingRelation>();
    const subItems = new Map<PendingRelation, PendingRelation | undefined>();
    for (const rel of ctx.relations) {
      if (!PARENT_ITEM.test(rel.name)) continue;
      const sub = ctx.relations.find((r) => r.dbId === rel.dbId && SUB_ITEMS.test(r.name));
      subItems.set(rel, sub);
      if (sub) skip.add(sub);
    }
    for (const rel of ctx.relations) {
      if (skip.has(rel)) continue;
      const resolved = rel.cells.map((c) => ({
        rowId: c.rowId,
        targets: c.ids.flatMap((id) => {
          const hit = ctx.rowByNotionId.get(id);
          return hit ? [hit] : [];
        }),
      }));
      const byDb = new Map<string, number>();
      for (const c of resolved)
        for (const t of c.targets) byDb.set(t.dbId, (byDb.get(t.dbId) ?? 0) + 1);
      const target = [...byDb].sort((a, b) => b[1] - a[1])[0]?.[0];
      const sub0 = subItems.get(rel);
      if (!target) {
        if (sub0) {
          skip.delete(sub0);
          ctx.relations.push(sub0);
        }
        continue;
      }
      const single = rel.cells.every((c) => c.ids.length <= 1);
      const nested = subItems.has(rel) && target === rel.dbId && single;
      const sub = nested ? subItems.get(rel) : undefined;
      // Text-Spalte "Sub-items" vorher entfernen, damit die Gegenseite ihren Namen bekommt
      if (sub) await this.databases.deleteProperty(ctx.user, rel.dbId, sub.textPropId);
      const prop = await this.databases.createProperty(ctx.user, rel.dbId, {
        name: rel.name,
        type: 'relation',
        config: {
          targetDatabaseId: target,
          twoWay: nested,
          limit: single ? 'one' : 'many',
          ...(nested ? { reverseName: sub?.name ?? 'Sub-items' } : {}),
        },
      });
      for (const c of resolved) {
        const ids = [...new Set(c.targets.filter((t) => t.dbId === target).map((t) => t.rowId))];
        if (ids.length)
          await this.rows.update(ctx.user, rel.dbId, c.rowId, { values: { [prop.id]: ids } });
      }
      await this.databases.deleteProperty(ctx.user, rel.dbId, rel.textPropId);
      if (nested) {
        // Tabellen zeigen die Unterelemente verschachtelt
        const db = await this.databases.get(ctx.user, rel.dbId);
        for (const v of db.views.filter((x) => x.type === 'table'))
          await this.databases.updateView(ctx.user, rel.dbId, v.id, {
            config: { subItems: { propertyId: prop.id } },
          });
      } else if (sub) {
        // Kein Eltern-Bezug auflösbar: "Sub-items" wie eine normale Relation behandeln
        skip.delete(sub);
        ctx.relations.push(sub);
      }
    }
  }

  private async importCsv(
    ctx: ImportCtx,
    tree: ReturnType<TransferService['buildTree']>,
    { csv, children: rowNodes }: TreeNode,
    name: string,
    parentId: string | null,
    inline = false,
  ): Promise<string> {
    const path = csv!;
    const table = parseCsv(strFromU8(ctx.files.get(path)!), MAX_CSV_ROWS);
    if (!table.length)
      throw new AppError('validation_failed', `${posix.basename(path)}: leere CSV-Datei`);
    if (table.length > MAX_CSV_ROWS + 1)
      ctx.result.warnings.push(`${name}: nur die ersten ${MAX_CSV_ROWS} Zeilen`);
    const header = table[0]!.map((h, i) => h.trim() || `Spalte ${i + 1}`);
    const body = table.slice(1, MAX_CSV_ROWS + 1);
    const titleIdx = Math.max(
      0,
      header.findIndex((h) => /^(name|title|titel|aufgabe)$/i.test(h)),
    );

    const db: DatabaseDto = await this.databases.create(ctx.user, ctx.workspaceId, {
      title: name,
      ...(parentId ? { parentId } : { scope: ctx.scope }),
      inline: inline && !!parentId,
      insertBlock: false,
    });
    ctx.result.databases++;
    if (inline && parentId) ctx.inlineDbs.add(db.id);
    const titleProp = db.properties.find((p) => p.type === 'title')!;
    await this.databases.updateProperty(ctx.user, db.id, titleProp.id, {
      name: header[titleIdx]!.slice(0, 200),
    });
    // Standard-Spalte "Tags" entfernen: Spalten kommen aus der CSV
    for (const p of db.properties.filter((x) => x.type !== 'title'))
      await this.databases.deleteProperty(ctx.user, db.id, p.id);

    const columns: {
      idx: number;
      prop: PropertyDto;
      type: ColumnType;
      options: Map<string, string>;
    }[] = [];
    const used = new Set([header[titleIdx]!.toLowerCase()]);
    const relationCols = new Map<number, PendingRelation>();
    // Notion: "_all.csv" ordnet die Spalten anders als die Ansicht; die Ansicht ("Titel <id>.csv")
    // gibt die Reihenfolge vor, übrige Spalten folgen dahinter
    const viewPath = path.replace(/_all\.csv$/i, '.csv');
    const viewHeader =
      viewPath !== path && ctx.files.has(viewPath)
        ? (parseCsv(strFromU8(ctx.files.get(viewPath)!), 1)[0] ?? []).map((h) => h.trim())
        : [];
    const rank = (i: number) => {
      const k = viewHeader.indexOf(header[i]!);
      return k < 0 ? viewHeader.length + i : k;
    };
    const order = header.map((_, i) => i).sort((a, b) => rank(a) - rank(b));
    for (const i of order) {
      if (i === titleIdx) continue;
      let colName = header[i]!.slice(0, 200);
      while (used.has(colName.toLowerCase())) colName = `${colName} (2)`;
      used.add(colName.toLowerCase());
      const values = body.map((r) => r[i] ?? '');
      // Notion: Datei-Spalten enthalten Pfade auf Dateien im Export
      const filled = values.map((v) => v.trim()).filter(Boolean);
      // Notion-Relationen: "Titel (https://www.notion.so/Titel-<id>)", zunächst als Text
      const isRelation = filled.length > 0 && filled.every((v) => notionRelationIds(v));
      const inferred: ColumnType = isRelation
        ? 'text'
        : filled.length &&
            filled.every((v) => this.zipFiles(ctx, v, path)) &&
            filled.some((v) => this.zipFiles(ctx, v, path)!.some((f) => !isUrl(f)))
          ? 'files'
          : inferColumn(values);
      // Notion-Status ("Not started", "In progress", "Done") wird ein echter Status mit Gruppen
      // Personen: alle Namen (oder E-Mails) passen zu Mitgliedern des Workspace
      const members = await this.memberLookup(ctx);
      const isPerson =
        filled.length > 0 &&
        ['text', 'select', 'multi_select', 'email'].includes(inferred) &&
        filled.every((v) => splitNames(v).every((n) => members.has(n.toLowerCase())));
      const type: ColumnType = isPerson
        ? 'person'
        : inferred === 'select' && STATUS_COLUMN.test(colName)
          ? 'status'
          : inferred;
      const options = new Map<string, string>();
      if (type === 'select' || type === 'multi_select' || type === 'status') {
        const names = new Set(
          values
            .flatMap((v) => (type === 'multi_select' ? v.split(/,\s*/) : [v]))
            .map((v) => v.trim())
            .filter(Boolean),
        );
        [...names].slice(0, 100).forEach((n) => options.set(n, randomUUID()));
        // Notion-Status hat immer alle drei Gruppen; fehlende ergänzen, damit das Board sie zeigt
        if (type === 'status') {
          const de = [...names].some((n) =>
            /(offen|erledigt|arbeit|bearbeitung|fertig|abgeschlossen|abgegeben|begonnen|geplant|[äöüß])/i.test(
              n,
            ),
          );
          const fallback = de
            ? { todo: 'Offen', in_progress: 'In Arbeit', complete: 'Erledigt' }
            : { todo: 'Not Started', in_progress: 'In Progress', complete: 'Done' };
          const have = new Set([...names].map(statusGroup));
          for (const g of STATUS_GROUPS)
            if (!have.has(g) && !options.has(fallback[g])) options.set(fallback[g], randomUUID());
        }
      }
      // Zahlen: einheitliches Format (Euro, Dollar, Prozent) an die Spalte übernehmen
      const formats = new Set(filled.map((v) => parseNumber(v)?.format ?? null));
      const numberFormat = type === 'number' && formats.size === 1 ? [...formats][0] : null;
      const prop = await this.databases.createProperty(ctx.user, db.id, {
        name: colName,
        type,
        ...(numberFormat ? { config: { format: numberFormat } } : {}),
        ...(options.size
          ? {
              config: {
                options: [...options].map(([n, id], k) => ({
                  id,
                  name: n.slice(0, 100),
                  ...(type === 'status'
                    ? { color: STATUS_COLORS[statusGroup(n)], group: statusGroup(n) }
                    : { color: OPTION_COLORS[(k % (OPTION_COLORS.length - 1)) + 1] }),
                })),
              },
            }
          : {}),
      });
      columns.push({ idx: i, prop, type, options });
      if (isRelation)
        relationCols.set(i, {
          dbId: db.id,
          textPropId: prop.id,
          name: colName,
          cells: [],
        });
    }
    for (const rel of relationCols.values()) ctx.relations.push(rel);

    // Termine: zusätzlich eine Kalender-Ansicht (Notion exportiert seine Ansichten nicht)
    const dateCol = columns.find((c) => c.type === 'date');
    if (dateCol) {
      const view = await this.databases.createView(ctx.user, db.id, {
        name: ctx.user.locale === 'en' ? 'Calendar' : 'Kalender',
        type: 'calendar',
      });
      await this.databases.updateView(ctx.user, db.id, view.id, {
        config: { calendar: { datePropertyId: dateCol.prop.id } },
      });
    }
    // Status: zusätzlich ein Board nach Status, wie in Notions Vorlagen
    const statusCol = columns.find((c) => c.type === 'status');
    if (statusCol) {
      const view = await this.databases.createView(ctx.user, db.id, {
        name: 'Board',
        type: 'board',
      });
      await this.databases.updateView(ctx.user, db.id, view.id, {
        config: { groupBy: { propertyId: statusCol.prop.id } },
      });
    }

    // Zeilen-Seiten (Notion: Markdown je Zeile im gleichnamigen Ordner). Titel aus der Überschrift,
    // weil Notion lange Dateinamen kürzt; bei gleichem Titel entscheiden die Eigenschaften.
    const keys = new Set(header);
    const rowPages = new Map<string, RowPage[]>();
    for (const n of rowNodes) {
      if (!n.md) continue;
      const md = strFromU8(ctx.files.get(n.md)!);
      const note = ctx.vault?.note(n.md);
      const head = note ? { title: note.title, props: note.props } : parseRowPage(md, keys);
      const title = (head.title ?? stripId(posix.basename(n.key))).trim().toLowerCase();
      const list = rowPages.get(title) ?? [];
      list.push({ path: n.md, md, props: head.props, used: false, note, node: n });
      rowPages.set(title, list);
    }

    /** Zeilenseite zur Zeile: Inhalt, Verweise und im Vault auch Unterseiten */
    const attach = async (row: RowDto, page: RowPage) => {
      ctx.pageByPath.set(page.path.replace(/\.md$/i, ''), row.id);
      if (!page.note) return;
      const { note } = page;
      const children: string[] = [];
      for (const child of page.node.children) {
        const id = await this.importNode(ctx, tree, child, row.id);
        if (id) children.push(id);
      }
      ctx.pending.push(async () => {
        const content = await this.noteContent(ctx, note, keys);
        const text = JSON.stringify(content);
        for (const id of children)
          if (!text.includes(id)) content.push({ type: 'subpage', attrs: { pageId: id } });
        await this.writeDoc(row.id, content);
        await this.applyNoteMeta(row.id, note);
      });
    };

    for (const r of body) {
      const values: Record<string, unknown> = {};
      for (const c of columns) {
        const raw = (r[c.idx] ?? '').trim();
        const v =
          c.type === 'files'
            ? await this.fileValues(ctx, raw, path)
            : c.type === 'person'
              ? personIds(raw, ctx.members!)
              : this.cellValue(c.type, raw, c.options);
        if (v !== null) values[c.prop.id] = v;
      }
      const title = (r[titleIdx] ?? '').trim().slice(0, 2000);
      const row: RowDto = await this.rows.create(ctx.user, db.id, {
        title,
        values,
        templateId: 'none',
      });
      ctx.result.rows++;
      for (const [idx, rel] of relationCols) {
        const ids = notionRelationIds((r[idx] ?? '').trim());
        if (ids?.length) rel.cells.push({ rowId: row.id, ids });
      }
      const page = pickRowPage(rowPages.get(title.toLowerCase()), header, r);
      if (page) {
        await attach(row, page);
        if (page.note) continue;
        const notionId = NOTION_ROW_ID.exec(posix.basename(page.path, '.md'))?.[1];
        if (notionId) ctx.rowByNotionId.set(notionId.toLowerCase(), { dbId: db.id, rowId: row.id });
        ctx.pending.push(async () => {
          // Notion schreibt die Eigenschaften der Zeile an den Anfang: nur Text danach
          const content = await this.markdownContent(
            ctx,
            parseRowPage(page.md, keys).body,
            page.path,
          );
          if (content.length) await this.writeDoc(row.id, content);
        });
      }
    }
    // Im Vault dazugekommene Notizen ohne Zeile in der CSV werden neue Zeilen
    for (const page of [...rowPages.values()].flat()) {
      if (!page.note || page.used) continue;
      const values: Record<string, unknown> = {};
      for (const c of columns) {
        const raw = page.props.get(header[c.idx]!);
        if (!raw || c.type === 'files') continue;
        const v =
          c.type === 'person'
            ? personIds(raw, ctx.members!)
            : this.cellValue(c.type, raw, c.options);
        if (v !== null) values[c.prop.id] = v;
      }
      const row = await this.rows.create(ctx.user, db.id, {
        title: (page.note.title ?? posix.basename(page.path, '.md')).slice(0, 2000),
        values,
        templateId: 'none',
      });
      ctx.result.rows++;
      await attach(row, page);
    }
    return db.id;
  }

  /** Pfade einer Datei-Zelle (Notion: URL-kodiert, relativ zum Export oder zur CSV) */
  private zipFiles(ctx: ImportCtx, raw: string, csvPath: string): string[] | null {
    const out: string[] = [];
    for (const part of raw.split(/,\s+/)) {
      let p: string;
      try {
        p = decodeURIComponent(part.trim()).normalize('NFC');
      } catch {
        return null;
      }
      // Externe Dateien (Link statt Upload) stehen als https-Adresse in der Zelle
      if (/^https?:\/\/\S+$/i.test(part.trim())) {
        out.push(part.trim());
        continue;
      }
      if (!p || /^[a-z]+:/i.test(p) || !posix.extname(p)) return null;
      const candidates = [
        posix.normalize(posix.join(posix.dirname(csvPath), p)),
        posix.normalize(p),
      ];
      let hit = candidates.find((c) => !c.startsWith('..') && ctx.files.has(c));
      hit ??= [...ctx.files.keys()].find((k) => k.endsWith(`/${p}`));
      if (!hit) return null;
      out.push(hit);
    }
    return out.length ? out : null;
  }

  private async fileValues(ctx: ImportCtx, raw: string, csvPath: string) {
    if (!raw) return null;
    const out: FileValue[] = [];
    for (const p of this.zipFiles(ctx, raw, csvPath) ?? []) {
      if (isUrl(p)) {
        let name = 'Link';
        try {
          const u = new URL(p);
          name = decodeURIComponent(posix.basename(u.pathname)) || u.host;
        } catch {
          // Name bleibt "Link"
        }
        out.push({ type: 'external', url: p.slice(0, 2000), name: name.slice(0, 255) });
        continue;
      }
      if (!ctx.fileRefs.has(p)) {
        const name = posix.basename(p).slice(0, 255);
        try {
          const f = await this.files.uploadAny(
            ctx.user,
            ctx.workspaceId,
            Readable.from([Buffer.from(ctx.files.get(p)!)]),
            name,
          );
          ctx.fileRefs.set(p, { fileId: f.id, name });
        } catch (err) {
          ctx.fileRefs.set(p, null);
          ctx.result.warnings.push(`Datei ${name} übersprungen: ${(err as Error).message}`);
        }
      }
      const ref = ctx.fileRefs.get(p);
      if (ref) out.push({ type: 'file', ...ref });
    }
    return out.length ? out : null;
  }

  private cellValue(type: ColumnType, raw: string, options: Map<string, string>): unknown {
    if (!raw) return type === 'checkbox' ? false : null;
    switch (type) {
      case 'number':
        return parseNumber(raw)?.value ?? null;
      case 'checkbox':
        return TRUE_WORDS.has(raw.toLowerCase());
      case 'date': {
        const d = parseDateRange(raw, this.timeZone);
        return d ? { start: d.start, end: d.end, hasTime: d.hasTime, timeZone: null } : null;
      }
      case 'select':
      case 'status':
        return options.get(raw) ?? null;
      case 'multi_select':
        return raw
          .split(/,\s*/)
          .map((v) => options.get(v.trim()))
          .filter(Boolean);
      default:
        return raw.slice(0, 2000);
    }
  }

  /** Inhalt einer neuen Seite schreiben (wie bei Vorlagen) */
  private async writeDoc(pageId: string, nodes: PmNode[]) {
    if (!nodes.length) return;
    const doc = await this.store.loadDoc(pageId);
    appendPmContent(doc, nodes, () => randomUUID());
    const state = Buffer.from(Y.encodeStateAsUpdate(doc));
    await this.prisma.client.$transaction(async (tx) => {
      await tx.pageDoc.upsert({
        where: { pageId },
        create: { pageId, state },
        update: { state, version: { increment: 1 } },
      });
      await tx.pageDocUpdate.deleteMany({ where: { pageId } });
      await this.store.writeProjection(tx, pageId, projectDoc(doc));
    });
    doc.destroy();
  }

  // ---------------------------------------------------------------- Export

  /** Seite samt Unterseiten als ZIP (Markdown oder HTML, Bilder als Dateien, Datenbanken als CSV) */
  /** Mitglieder des Workspace nach Name und E-Mail, für Personen-Spalten im Import. */
  private async memberLookup(ctx: ImportCtx): Promise<Map<string, string>> {
    if (ctx.members) return ctx.members;
    const rows = await this.prisma.client.workspaceMember.findMany({
      where: { workspaceId: ctx.workspaceId, role: { not: 'GUEST' } },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
    const map = new Map<string, string>();
    const ambiguous = new Set<string>();
    for (const { user } of rows) {
      for (const key of [user.name.trim().toLowerCase(), user.email.toLowerCase()]) {
        if (!key) continue;
        if (map.has(key) && map.get(key) !== user.id) ambiguous.add(key);
        map.set(key, user.id);
      }
    }
    for (const k of ambiguous) map.delete(k);
    ctx.members = map;
    return map;
  }

  async docContent(pageId: string): Promise<PmNode[]> {
    const doc = await this.store.loadDoc(pageId);
    // Ein Whiteboard hat statt Text Elemente: Rahmen, Zettel, Bilder und Seitenkarten als Blöcke
    const content = [...((docToJson(doc).content ?? []) as PmNode[]), ...boardToPm(doc)];
    doc.destroy();
    return content;
  }

  async exportPage(user: AuthUser, pageId: string, format: 'markdown' | 'html') {
    const { page: root } = await this.perms.requirePage(user.id, pageId);
    const zip: Zippable = {};
    const ext = format === 'html' ? 'html' : 'md';
    const used = new Set<string>();
    const fileName = (dir: string, base: string, e: string) => {
      const safe = (base.replace(/[\\/:*?"<>|]|\p{Cc}/gu, '_').trim() || 'Ohne Titel').slice(0, 80);
      let n = `${dir}${safe}.${e}`;
      for (let i = 2; used.has(n.toLowerCase()); i++) n = `${dir}${safe} (${i}).${e}`;
      used.add(n.toLowerCase());
      return n;
    };
    // Sichtbarer Teilbaum (Rechte je Seite)
    const subtree = await this.prisma.client.$queryRaw<Pick<Page, 'id' | 'title' | 'kind'>[]>`
      SELECT p.id::text AS id, p.title, p.kind FROM pages p
       WHERE p.path <@ (SELECT path FROM pages WHERE id = ${root.id}::uuid)
         AND p.deleted_at IS NULL
         AND (p.kind IN ('PAGE', 'DATABASE') OR p.id = ${root.id}::uuid)
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY nlevel(p.path), p.position LIMIT ${MAX_EXPORT_PAGES}`;
    const byId = new Map(subtree.map((p) => [p.id, p]));
    const paths = new Map<string, string>();
    const parents = await this.prisma.client.page.findMany({
      where: { id: { in: [...byId.keys()] } },
      select: { id: true, parentId: true },
    });
    const parentOf = new Map(parents.map((p) => [p.id, p.parentId]));
    for (const p of subtree) {
      const parentPath = p.id === root.id ? '' : (paths.get(parentOf.get(p.id) ?? '') ?? '');
      const dir = parentPath ? `${parentPath.replace(/\.(md|html|csv)$/, '')}/` : '';
      paths.set(p.id, fileName(dir, p.title, p.kind === 'DATABASE' ? 'csv' : ext));
    }
    // Datenbanken: CSV, dazu Zeilen mit Inhalt als eigene Datei im gleichnamigen Ordner wie bei
    // Notion ("# Titel", Eigenschaften "Name: Wert", Inhalt). Der Import liest das wieder ein.
    const pages: {
      id: string;
      title: string;
      content: PmNode[];
      props?: [string, string][];
    }[] = [];
    let rowPages = 0;
    const attachments = new Map<string, string>();
    const tables: {
      id: string;
      title: string;
      table: { header: string[]; rows: { row: { id: string }; cells: string[] }[] };
    }[] = [];
    for (const p of subtree) {
      const path = paths.get(p.id)!;
      if (p.kind !== 'DATABASE') {
        const props =
          p.kind === 'DATABASE_ROW' && root.databaseId
            ? await this.rowProps(user, root.databaseId, p.id)
            : [];
        pages.push({ id: p.id, title: p.title, content: await this.docContent(p.id), props });
        continue;
      }
      const table = await this.databaseTable(user, p.id);
      const dir = `${path.replace(/\.csv$/, '')}/`;
      // Dateien-Eigenschaften wie bei Notion: Datei im Ordner der Zeile beilegen, in der CSV der
      // relative Pfad. Der Import liest das wieder ein.
      table.columns.forEach((col, i) => {
        if (col.type !== 'files') return;
        for (const { row, cells } of table.rows) {
          const list = row.values[col.id];
          if (!Array.isArray(list) || !list.length) continue;
          cells[i + 1] = (list as FileValue[])
            .map((f) => {
              if (f.type === 'external') return f.url;
              const base = (row.title || 'Ohne Titel').replace(/[\\/:*?"<>|]|\p{Cc}/gu, '_').trim();
              const name = f.name.replace(/[\\/:*?"<>|]|\p{Cc}/gu, '_').trim() || 'Datei';
              const folder = `${dir}${base.slice(0, 80) || 'Ohne Titel'}/`;
              const ext = posix.extname(name);
              const stem = name.slice(0, name.length - ext.length);
              let target = `${folder}${name}`;
              for (let n = 2; used.has(target.toLowerCase()); n++)
                target = `${folder}${stem} (${n})${ext}`;
              used.add(target.toLowerCase());
              attachments.set(target, f.fileId);
              return encodeURI(posix.relative(posix.dirname(path), target));
            })
            .join(', ');
        }
      });
      tables.push({ id: p.id, title: p.title, table });
      zip[path] = new TextEncoder().encode(
        toCsv([table.header, ...table.rows.map((r) => r.cells)]),
      );
      // Nur Zeilen laden, für die überhaupt Inhalt gespeichert ist (große Datenbanken)
      const ids = table.rows.map((r) => r.row.id);
      const [docs, updates] = await Promise.all([
        this.prisma.client.pageDoc.findMany({
          where: { pageId: { in: ids } },
          select: { pageId: true },
        }),
        this.prisma.client.pageDocUpdate.findMany({
          where: { pageId: { in: ids } },
          select: { pageId: true },
          distinct: ['pageId'],
        }),
      ]);
      const withDoc = new Set([...docs, ...updates].map((d) => d.pageId));
      for (const { row, cells } of table.rows) {
        if (rowPages >= MAX_EXPORT_PAGES) break;
        if (!withDoc.has(row.id)) continue;
        const content = await this.docContent(row.id);
        if (!content.some((n) => n.type !== 'paragraph' || n.content?.length)) continue;
        rowPages++;
        byId.set(row.id, { id: row.id, title: row.title, kind: 'PAGE' });
        paths.set(row.id, fileName(dir, row.title, ext));
        const props = table.header
          .map((h, i) => [h, cells[i] ?? ''] as [string, string])
          .slice(1)
          .filter(([, v]) => v !== '');
        pages.push({ id: row.id, title: row.title, content, props });
      }
    }
    // HTML wie bei Notion: Datenbank zusätzlich als Tabelle zum Anschauen, Titel verlinken die
    // Zeilenseiten. Links auf die Datenbank zeigen dann auf diese Datei statt auf die CSV.
    if (format === 'html') {
      for (const { id, title, table } of tables) {
        const csvPath = paths.get(id)!;
        let htmlPath = csvPath.replace(/\.csv$/, '.html');
        if (used.has(htmlPath.toLowerCase()))
          htmlPath = fileName(csvPath.slice(0, csvPath.lastIndexOf('/') + 1), title, 'html');
        else used.add(htmlPath.toLowerCase());
        paths.set(id, htmlPath);
        const text = (t: string): PmNode[] => (t ? [{ type: 'text', text: t }] : []);
        const cell = (type: string, inline: PmNode[]): PmNode => ({
          type,
          content: [{ type: 'paragraph', content: inline }],
        });
        pages.push({
          id,
          title,
          content: [
            {
              type: 'table',
              content: [
                {
                  type: 'tableRow',
                  content: table.header.map((h) => cell('tableHeader', text(h))),
                },
                ...table.rows.map(({ row, cells }) => ({
                  type: 'tableRow',
                  content: cells.map((c, i) =>
                    cell(
                      'tableCell',
                      i === 0 && paths.has(row.id)
                        ? [{ type: 'mention', attrs: { kind: 'page', targetId: row.id } }]
                        : text(c),
                    ),
                  ),
                })),
              ],
            },
          ],
        });
      }
    }
    const media = new Map<string, string>();
    for (const { id, title, content, props } of pages) {
      const path = paths.get(id)!;
      const rel = (target: string) =>
        posix.relative(posix.dirname(path), target) || posix.basename(target);
      const o = {
        pageLink: (id: string) => {
          const t = byId.get(id);
          const target = paths.get(id);
          return t && target
            ? { title: t.title || 'Ohne Titel', href: encodeURI(rel(target)) }
            : null;
        },
        mediaSrc: (src: string) => {
          const m = /^\/api\/files\/([0-9a-f-]{36})/.exec(src);
          if (!m) return src;
          if (!media.has(m[1]!)) media.set(m[1]!, `_dateien/${m[1]}`);
          return encodeURI(rel(media.get(m[1]!)!));
        },
      };
      let text = format === 'html' ? pmToHtml(title, content, o) : pmToMarkdown(title, content, o);
      if (props?.length) text = withProperties(text, props, format);
      zip[path] = new TextEncoder().encode(text);
    }
    // Eingebettete Dateien des Workspace beilegen
    if (media.size) {
      const rows = await this.prisma.client.file.findMany({
        where: { id: { in: [...media.keys()] }, workspaceId: root.workspaceId },
      });
      for (const f of rows) {
        const chunks: Buffer[] = [];
        for await (const c of await this.files.storage.get(f.storageKey)) chunks.push(c as Buffer);
        const ext2 = f.originalName?.split('.').pop() ?? f.mime.split('/')[1] ?? 'bin';
        const target = `${media.get(f.id)!}.${ext2}`;
        zip[target] = new Uint8Array(Buffer.concat(chunks));
        // Pfade im Text ohne Endung: auf die Datei mit Endung umschreiben
        for (const [k, v] of Object.entries(zip)) {
          if (!(v instanceof Uint8Array) || !/\.(md|html)$/.test(k)) continue;
          const s = new TextDecoder().decode(v);
          const relTarget = encodeURI(posix.relative(posix.dirname(k), media.get(f.id)!));
          if (s.includes(relTarget))
            zip[k] = new TextEncoder().encode(s.split(relTarget).join(`${relTarget}.${ext2}`));
        }
      }
    }
    if (attachments.size) {
      const rows = await this.prisma.client.file.findMany({
        where: { id: { in: [...new Set(attachments.values())] }, workspaceId: root.workspaceId },
      });
      const byFile = new Map(rows.map((f) => [f.id, f]));
      for (const [target, fileId] of attachments) {
        const f = byFile.get(fileId);
        if (!f) continue;
        const chunks: Buffer[] = [];
        for await (const c of await this.files.storage.get(f.storageKey)) chunks.push(c as Buffer);
        zip[target] = new Uint8Array(Buffer.concat(chunks));
      }
    }
    const name = `${(root.title || 'Ohne Titel').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80)}.zip`;
    return { name, data: Buffer.from(zipSync(zip, { level: 6 })) };
  }

  /** Alle Zeilen einer Datenbank als CSV (Werte als Text wie in der Tabelle) */
  /** CSV-Download einer Datenbank, Dateiname nach ihrem Titel. */
  async exportCsv(user: AuthUser, databaseId: string) {
    const db = await this.databases.get(user, databaseId);
    const title = (db.title || 'Ohne Titel').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
    return { name: `${title}.csv`, csv: await this.databaseCsv(user, databaseId) };
  }

  async databaseCsv(user: AuthUser, databaseId: string): Promise<string> {
    const t = await this.databaseTable(user, databaseId);
    return toCsv([t.header, ...t.rows.map((r) => r.cells)]);
  }

  /** Eigenschaften einer Zeile; ohne Zugriff auf die Datenbank (nur Zeile geteilt) keine */
  private async rowProps(user: AuthUser, databaseId: string, rowId: string) {
    const table = await this.databaseTable(user, databaseId).catch((e: unknown) => {
      if (e instanceof AppError) return null;
      throw e;
    });
    const cells = table?.rows.find((r) => r.row.id === rowId)?.cells ?? [];
    return cells
      .map((v, i) => [table!.header[i]!, v] as [string, string])
      .slice(1)
      .filter(([, v]) => v !== '');
  }

  /** Kopfzeile und Zellen (als Text wie in der Tabelle) aller Zeilen einer Datenbank. */
  async databaseTable(user: AuthUser, databaseId: string) {
    const db = await this.databases.get(user, databaseId);
    const props = db.properties.filter((p) => p.type !== 'button');
    const titleProp = props.find((p) => p.type === 'title');
    const others = props.filter((p) => p.type !== 'title');
    const all: RowDto[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 500; page++) {
      const res = await this.rows.query(user, databaseId, { limit: 200, cursor });
      all.push(...res.rows);
      cursor = res.nextCursor;
      if (!cursor) break;
    }
    // Personen mit Namen statt IDs ausgeben (wie die Tabelle)
    const ids = new Set<string>();
    for (const r of all) {
      ids.add(r.createdById);
      ids.add(r.lastEditedById);
      for (const p of others)
        if (p.type === 'person' && Array.isArray(r.values[p.id]))
          for (const id of r.values[p.id] as string[]) ids.add(id);
    }
    const users = await this.prisma.client.user.findMany({
      where: { id: { in: [...ids].filter(Boolean) } },
      select: { id: true, name: true, email: true },
    });
    const names = new Map(users.map((u) => [u.id, u.name || u.email]));
    const header = [titleProp?.name ?? 'Name', ...others.map((p) => p.name)];
    const rows = all.map((r) => ({
      row: r,
      cells: [r.title, ...others.map((p) => csvCell(p, r, (id) => names.get(id) ?? id))],
    }));
    return { header, rows, columns: others };
  }
}

/**
 * Dateiname aus einer ZIP-Datei. Ohne UTF-8-Kennzeichen liest fflate Namen als Latin-1 ("KlÃ¤ren"),
 * viele Werkzeuge setzen das Kennzeichen aber nicht. Sind die Bytes gültiges UTF-8, gilt UTF-8.
 * Dazu NFC, weil macOS Umlaute zerlegt speichert, Links im Text aber meist zusammengesetzt sind.
 */
export function zipEntryName(name: string): string {
  if (/[\u0080-\u00ff]/.test(name) && ![...name].some((c) => c.charCodeAt(0) > 0xff)) {
    try {
      const bytes = Uint8Array.from(name, (c) => c.charCodeAt(0));
      name = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      // kein UTF-8: Latin-1 stimmt
    }
  }
  return name.normalize('NFC');
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * Vault: jeder Ordner mit Notizen wird eine Seite. Liegt darin eine Notiz mit seinem Namen
 * ("Projekt/Projekt.md", Folder-Notes), ist sie die Seite des Ordners.
 */
function addFolders(nodes: Map<string, TreeNode>) {
  for (const n of [...nodes.values()]) {
    for (let dir = posix.dirname(n.key); dir !== '.'; dir = posix.dirname(dir)) {
      if (nodes.has(dir)) continue;
      const inside = nodes.get(posix.join(dir, posix.basename(dir)));
      if (inside && !inside.folder) {
        inside.folder = dir;
        nodes.set(dir, inside);
      } else nodes.set(dir, { key: dir, folder: dir, children: [] });
    }
  }
}

/** Namen in einer Personen-Zelle ("Alex Beispiel, Kim") */
function splitNames(raw: string): string[] {
  return raw
    .split(/,\s*/)
    .map((n) => n.trim())
    .filter(Boolean);
}

function personIds(raw: string, members: Map<string, string>): string[] | null {
  const ids = [...new Set(splitNames(raw).flatMap((n) => members.get(n.toLowerCase()) ?? []))];
  return ids.length ? ids : null;
}

/** Eigenschaften einer Zeile unter die Überschrift setzen (Notion-Format der Zeilenseiten). */
export function withProperties(
  text: string,
  props: [string, string][],
  format: 'markdown' | 'html',
): string {
  if (format === 'markdown') {
    const lines = props.map(([k, v]) => `${k}: ${v.replace(/\s*\n\s*/g, ' ')}`).join('\n');
    return text.replace(/^(# .*\n)\n?/, `$1\n${lines}\n\n`);
  }
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const table = `<table class="properties">${props
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`)
    .join('')}</table>`;
  return text.replace(/(<h1>.*<\/h1>\n)/, `$1${table}\n`);
}

/** Text einer Zelle im CSV-Export, so wie die Tabelle sie zeigt. */
export function csvCell(p: PropertyDto, row: RowDto, person: (id: string) => string): string {
  switch (p.type) {
    case 'created_time':
      return row.createdAt;
    case 'last_edited_time':
      return row.lastEditedAt;
    case 'created_by':
      return person(row.createdById);
    case 'last_edited_by':
      return person(row.lastEditedById);
  }
  const v = row.values[p.id];
  if (v === null || v === undefined) return p.type === 'checkbox' ? 'Nein' : '';
  const opts = (p.config as { options?: { id: string; name: string }[] }).options ?? [];
  const opt = (id: unknown) => opts.find((o) => o.id === id)?.name ?? '';
  switch (p.type) {
    case 'select':
    case 'status':
      return opt(v);
    case 'multi_select':
      return (v as string[]).map(opt).filter(Boolean).join(', ');
    case 'checkbox':
      return v ? 'Ja' : 'Nein';
    case 'date':
      return dateText(v as { start: string; end: string | null });
    case 'unique_id': {
      const prefix = (p.config as { prefix?: string | null }).prefix;
      return prefix ? `${prefix}-${String(v)}` : String(v);
    }
    case 'relation':
      return (v as string[]).map((id) => row.refs?.[id]?.title ?? id).join(', ');
    case 'person':
      return Array.isArray(v) ? (v as string[]).map(person).join(', ') : String(v);
    case 'files':
      return Array.isArray(v)
        ? v
            .map((x) =>
              typeof x === 'object' && x && 'name' in x
                ? String((x as { name: unknown }).name)
                : String(x),
            )
            .join(', ')
        : String(v);
    case 'formula':
    case 'rollup':
      return Array.isArray(v)
        ? (v as ComputedItem[]).map(computedText).join(', ')
        : computedText(v as ComputedItem);
    default:
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
}

function dateText(d: { start: string; end: string | null }): string {
  return d.end ? `${d.start} → ${d.end}` : d.start;
}

function computedText(v: ComputedItem): string {
  if (typeof v === 'boolean') return v ? 'Ja' : 'Nein';
  if (typeof v === 'number' || typeof v === 'string') return String(v);
  if ('kind' in v) return v.kind === 'person' ? v.name : v.title;
  return dateText(v);
}

interface RowPage {
  path: string;
  md: string;
  props: Map<string, string>;
  used: boolean;
  /** Obsidian-Vault: gelesene Notiz statt Notions Aufbau */
  note?: VaultNote;
  node: TreeNode;
}

/**
 * Notion-Zeilenseite zerlegen: "# Titel", dann ein Block "Eigenschaft: Wert"-Zeilen (nur Spalten
 * der CSV), dann der eigentliche Inhalt.
 */
export function parseRowPage(md: string, columns: Set<string>) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const props = new Map<string, string>();
  let i = 0;
  while (i < lines.length && !lines[i]!.trim()) i++;
  let title: string | null = null;
  if (lines[i]?.startsWith('# ')) title = lines[i++]!.slice(2).trim();
  let j = i;
  while (j < lines.length && !lines[j]!.trim()) j++;
  for (; j < lines.length; j++) {
    const m = /^([^:\n]{1,200}):\s?(.*)$/.exec(lines[j]!);
    if (!m || !columns.has(m[1]!.trim())) break;
    props.set(m[1]!.trim(), m[2]!.trim());
  }
  return { title, props, body: lines.slice(props.size ? j : i).join('\n') };
}

/** Passende Zeilenseite für eine CSV-Zeile: gleicher Titel, möglichst viele gleiche Werte */
function pickRowPage(
  candidates: RowPage[] | undefined,
  header: string[],
  row: string[],
): RowPage | null {
  let best: RowPage | null = null;
  let bestScore = -1;
  for (const c of candidates ?? []) {
    if (c.used) continue;
    let score = 0;
    header.forEach((h, i) => {
      const v = c.props.get(h);
      if (v !== undefined && v === (row[i] ?? '').trim()) score++;
    });
    if (score > bestScore) [best, bestScore] = [c, score];
  }
  if (best) best.used = true;
  return best;
}

/**
 * Baum eines flachen Notion-Exports: Zeilenseiten gehören zur Datenbank, in der eine Zeile
 * denselben Titel hat (bei mehreren Treffern die mit den meisten passenden Eigenschaften), alle
 * übrigen Seiten und Datenbanken zu der Seite, die auf sie verlinkt.
 */
function flatParents(
  sorted: TreeNode[],
  nodes: Map<string, TreeNode>,
  files: Map<string, Uint8Array>,
): Map<TreeNode, TreeNode> {
  const parent = new Map<TreeNode, TreeNode>();
  const tables = sorted
    .filter((n) => n.csv)
    .map((n) => {
      const rows = parseCsv(strFromU8(files.get(n.csv!)!), MAX_CSV_ROWS);
      const header = (rows[0] ?? []).map((h) => h.trim());
      const titleIdx = Math.max(
        0,
        header.findIndex((h) => /^(name|title|titel|aufgabe)$/i.test(h)),
      );
      const titles = new Set(rows.slice(1).map((r) => (r[titleIdx] ?? '').trim().toLowerCase()));
      return { node: n, columns: new Set(header), titles };
    });
  const texts = new Map(sorted.filter((n) => n.md).map((n) => [n, strFromU8(files.get(n.md!)!)]));
  const isAncestor = (a: TreeNode, of: TreeNode) => {
    for (let p = parent.get(of); p; p = parent.get(p)) if (p === a) return true;
    return false;
  };
  // 1. Zeilenseiten mit Eigenschaften ("Status: Done") eindeutig zuordnen
  const weak = new Map<TreeNode, TreeNode>();
  for (const [n, md] of texts) {
    if (n.csv) continue;
    let best: TreeNode | undefined;
    let bestScore = 0;
    for (const t of tables) {
      const head = parseRowPage(md, t.columns);
      const title = (head.title ?? stripId(posix.basename(n.key))).trim().toLowerCase();
      if (!t.titles.has(title)) continue;
      if (!head.props.size) {
        if (!weak.has(n)) weak.set(n, t.node);
        continue;
      }
      if (head.props.size > bestScore) {
        best = t.node;
        bestScore = head.props.size;
      }
    }
    if (best) parent.set(n, best);
  }
  // 2. Verlinkte Seiten und Datenbanken werden Kinder der verlinkenden Seite
  for (const [n, md] of texts) {
    if (!n.md) continue;
    for (const key of linkTargets(md, n.md)) {
      const child = nodes.get(key);
      if (!child || child === n || parent.has(child) || isAncestor(child, n)) continue;
      parent.set(child, n);
    }
  }
  // 3. Zeilenseiten ohne Eigenschaften, auf die nichts verlinkt
  for (const [n, db] of weak) if (!parent.has(n)) parent.set(n, db);
  return parent;
}

/** Ziele der relativen Links einer Markdown-Datei (Pfad ohne Endung, "_all" entfernt) */
export function linkTargets(md: string, path: string): Set<string> {
  const out = new Set<string>();
  for (const m of md.matchAll(/\]\(([^)\s]+)\)/g)) {
    const href = m[1]!;
    if (/^[a-z]+:/i.test(href) || href.startsWith('/') || href.startsWith('#')) continue;
    try {
      const p = posix.normalize(
        posix.join(posix.dirname(path), decodeURIComponent(href).normalize('NFC')),
      );
      out.add(p.replace(/\.(md|csv)$/i, '').replace(/_all$/, ''));
    } catch {
      /* kaputter Link */
    }
  }
  return out;
}

/** Absätze, die nur aus einem Link auf eine Inline-Datenbank bestehen, werden zum Datenbank-Block */
function embedDatabases(content: PmNode[], ctx: ImportCtx): PmNode[] {
  if (!ctx.inlineDbs.size) return content;
  const byHref = new Map([...ctx.inlineDbs].map((id) => [`/w/${ctx.workspaceId}/p/${id}`, id]));
  const placed = new Set<string>();
  return content.map((n) => {
    if (n.type !== 'paragraph' || !n.content?.length) return n;
    let id: string | undefined;
    for (const c of n.content) {
      if (c.type !== 'text') return n;
      const href = c.marks?.find((m) => m.type === 'link')?.attrs?.href;
      if (typeof href === 'string') {
        const target = byHref.get(href);
        if (!target || (id && id !== target)) return n;
        id = target;
      } else if (c.text?.trim()) return n;
    }
    if (!id || placed.has(id)) return n;
    placed.add(id);
    return { type: 'database', attrs: { databaseId: id } };
  });
}

const isUrl = (s: string) => /^https?:\/\//i.test(s);
