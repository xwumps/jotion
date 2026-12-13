import { Inject, Injectable, Logger } from '@nestjs/common';
import { SafeHttpClient, type SafeHttpResponse } from '@jotion/integrations';
import type { CoverCredit, FileDto, StockImageDto, StockSearchDto } from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { AppError } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { FilesService } from '../files/files.service';
import { PermissionService } from '../permissions/permission.service';

/** Openverse: frei lizenzierte Bilder (Flickr, Wikimedia u. a.), anonym ohne API-Key nutzbar */
export const OPENVERSE = 'https://api.openverse.org/v1';
const PAGE_SIZE = 18;

interface OpenverseImage {
  id: string;
  title?: string | null;
  url?: string | null;
  thumbnail?: string | null;
  creator?: string | null;
  license?: string | null;
  license_version?: string | null;
  foreign_landing_url?: string | null;
  width?: number | null;
  height?: number | null;
}

/** Nur GET, als Feld, damit Tests es ersetzen können */
export interface StockHttp {
  get(url: string, headers?: Record<string, string>): Promise<SafeHttpResponse>;
}

const https = (u: string | null | undefined): string | null => {
  if (!u) return null;
  try {
    return new URL(u).protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
};

function credit(img: OpenverseImage): CoverCredit {
  const license = img.license
    ? `${img.license === 'cc0' || img.license === 'pdm' ? '' : 'CC '}${img.license.toUpperCase()}${
        img.license_version ? ` ${img.license_version}` : ''
      }`.trim()
    : undefined;
  return {
    title: img.title?.slice(0, 300) || undefined,
    author: img.creator?.slice(0, 200) || undefined,
    license: license?.slice(0, 40),
    url: https(img.foreign_landing_url) ?? `https://openverse.org/image/${img.id}`,
  };
}

/**
 * 1.3.6: Stockbilder für Cover. Die Suche läuft über den Server (die Seite darf nur mit dem
 * eigenen Server sprechen); ein gewähltes Bild wird heruntergeladen und wie ein Upload
 * gespeichert, so bleibt das Cover auch ohne Openverse erhalten.
 */
@Injectable()
export class StockService {
  private readonly logger = new Logger('Stock');
  private readonly enabled: boolean;
  http: StockHttp;

  constructor(
    private readonly files: FilesService,
    private readonly perms: PermissionService,
    @Inject(SERVER_ENV) env: ServerEnv,
  ) {
    this.enabled = env.JOTION_STOCK_IMAGES;
    this.http = new SafeHttpClient({
      allowlist: env.JOTION_SSRF_ALLOWLIST,
      timeoutMs: 15_000,
      maxBytes: 12 * 1024 * 1024,
      maxRedirects: 3,
      userAgent: 'Jotion/1.0 (Cover-Bilder)',
    });
  }

  private requireEnabled(): void {
    if (!this.enabled) throw new AppError('not_found', 'Stockbilder sind auf diesem Server aus');
  }

  private async json<T>(url: string): Promise<T> {
    let res: SafeHttpResponse;
    try {
      res = await this.http.get(url, { Accept: 'application/json' });
    } catch (err) {
      this.logger.warn(`Openverse nicht erreichbar: ${(err as Error).message}`);
      throw new AppError('bad_request', 'Bilddienst nicht erreichbar');
    }
    if (res.status === 404) throw new AppError('not_found', 'Bild nicht gefunden');
    if (res.status === 429)
      throw new AppError('rate_limited', 'Zu viele Suchen, bitte kurz warten');
    if (res.status !== 200) throw new AppError('bad_request', 'Bilddienst nicht erreichbar');
    try {
      return JSON.parse(res.body.toString('utf8')) as T;
    } catch {
      throw new AppError('bad_request', 'Bilddienst nicht erreichbar');
    }
  }

  async search(q: string, page: number): Promise<StockSearchDto> {
    this.requireEnabled();
    const first = await this.searchOnce(q, page);
    // Ganzer Seitentitel ohne Treffer: mit dem aussagekräftigsten (längsten) Wort weitersuchen
    const words = q.split(/\s+/).filter((w) => w.length > 2);
    if (first.results.length || page > 1 || words.length < 2) return first;
    const longest = words.reduce((a, b) => (b.length > a.length ? b : a));
    return this.searchOnce(longest, 1);
  }

  private async searchOnce(q: string, page: number): Promise<StockSearchDto> {
    const params = new URLSearchParams({
      q,
      page: String(page),
      page_size: String(PAGE_SIZE),
      mature: 'false',
      aspect_ratio: 'wide',
    });
    const data = await this.json<{ results?: OpenverseImage[]; page_count?: number }>(
      `${OPENVERSE}/images/?${params}`,
    );
    const results: StockImageDto[] = [];
    for (const img of data.results ?? []) {
      const thumb = https(img.thumbnail);
      if (!thumb || typeof img.id !== 'string') continue;
      results.push({
        id: img.id,
        thumb,
        width: img.width ?? null,
        height: img.height ?? null,
        credit: credit(img),
      });
    }
    return { results, hasMore: page < (data.page_count ?? 0) };
  }

  /** Bild laden und als Datei im Workspace speichern (Rechte prüft der FilesService) */
  async import(
    user: AuthUser,
    workspaceId: string,
    id: string,
  ): Promise<{ file: FileDto; credit: CoverCredit }> {
    this.requireEnabled();
    await this.perms.requireMember(user.id, workspaceId);
    const img = await this.json<OpenverseImage>(`${OPENVERSE}/images/${encodeURIComponent(id)}/`);
    const url = https(img.url);
    if (!url) throw new AppError('bad_request', 'Bild nicht verfügbar');
    let res: SafeHttpResponse;
    try {
      res = await this.http.get(url, { Accept: 'image/*' });
    } catch (err) {
      this.logger.warn(`Bild nicht ladbar: ${(err as Error).message}`);
      throw new AppError('bad_request', 'Bild nicht verfügbar');
    }
    if (res.status !== 200 || res.truncated)
      throw new AppError('bad_request', 'Bild nicht verfügbar');
    const file = await this.files.uploadImage(
      user,
      workspaceId,
      res.body,
      `${(img.title || 'openverse').slice(0, 80)}.jpg`,
    );
    return { file, credit: credit(img) };
  }
}
