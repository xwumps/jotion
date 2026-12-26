import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { MAX_IMAGE_UPLOAD_BYTES, type LinkPreviewDto } from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { AppError } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { RateLimitService } from '../common/rate-limit.service';
import { SafeHttpClient, SsrfError, type SafeHttpResponse } from '@jotion/integrations';
import { SERVER_ENV } from '../config/config.module';
import { RedisService } from '../infra/redis.service';
import { PermissionService } from '../permissions/permission.service';
import { decodeBody, parseOpenGraph } from './og-parser';

const CACHE_TTL_SECONDS = 24 * 60 * 60;
const FAILURE_TTL_SECONDS = 10 * 60;

const emptyPreview = (url: string): LinkPreviewDto => ({
  url,
  title: null,
  description: null,
  image: null,
  siteName: new URL(url).hostname.replace(/^www\./, ''),
  favicon: null,
});
const isPage = (res: SafeHttpResponse) =>
  res.status >= 200 && res.status < 300 && /text\/html|application\/xhtml/i.test(res.contentType);
/** Verbotene Ziele melden; nicht erreichbare Seiten sind dagegen kein Fehler */
function rethrowBlocked(err: unknown): void {
  if (err instanceof SsrfError && /nicht erlaubt|Nur |Ungültige|Zugangsdaten/.test(err.message))
    throw new AppError('bad_request', err.message);
}

/** Link-Vorschau für Bookmarks: OpenGraph-Daten über den SSRF-geschützten HTTP-Client. */
@Injectable()
export class LinkPreviewService {
  private readonly logger = new Logger('LinkPreview');
  private readonly http: SafeHttpClient;
  /** Ganze Seite für den Lesemodus: der Text steht oft weit hinten */
  private readonly pageHttp: SafeHttpClient;
  private readonly imageHttp: SafeHttpClient;

  constructor(
    private readonly perms: PermissionService,
    private readonly redis: RedisService,
    private readonly limits: RateLimitService,
    @Inject(SERVER_ENV) env: ServerEnv,
  ) {
    this.http = new SafeHttpClient({
      allowlist: env.JOTION_SSRF_ALLOWLIST,
      timeoutMs: 5000,
      maxBytes: 512 * 1024,
      maxRedirects: 3,
    });
    this.pageHttp = new SafeHttpClient({
      allowlist: env.JOTION_SSRF_ALLOWLIST,
      timeoutMs: 10_000,
      maxBytes: 3 * 1024 * 1024,
      maxRedirects: 5,
    });
    this.imageHttp = new SafeHttpClient({
      allowlist: env.JOTION_SSRF_ALLOWLIST,
      timeoutMs: 10_000,
      maxBytes: MAX_IMAGE_UPLOAD_BYTES,
      maxRedirects: 3,
    });
  }

  async preview(user: AuthUser, workspaceId: string, rawUrl: string): Promise<LinkPreviewDto> {
    await this.perms.requireMember(user.id, workspaceId);
    let url: string;
    try {
      const u = new URL(rawUrl.includes('://') ? rawUrl : `https://${rawUrl}`);
      u.hash = '';
      url = u.toString();
    } catch {
      throw new AppError('bad_request', 'Ungültige URL');
    }
    const key = `jotion:linkpreview:${createHash('sha256').update(url).digest('hex')}`;
    const cached = await this.redis.client.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as LinkPreviewDto;

    await this.limits.hit(`linkpreview:${user.id}`, 60, 60);
    let result: LinkPreviewDto;
    try {
      const res = await this.http.get(url);
      result = isPage(res)
        ? { ...parseOpenGraph(decodeBody(res.body, res.contentType), res.url), url }
        : emptyPreview(url);
    } catch (err) {
      rethrowBlocked(err);
      this.logger.debug(`Vorschau für ${new URL(url).hostname} fehlgeschlagen: ${String(err)}`);
      result = emptyPreview(url);
      await this.redis.client
        .set(key, JSON.stringify(result), 'EX', FAILURE_TTL_SECONDS)
        .catch(() => undefined);
      return result;
    }
    await this.redis.client
      .set(key, JSON.stringify(result), 'EX', CACHE_TTL_SECONDS)
      .catch(() => undefined);
    return result;
  }

  /** Vorschau samt HTML der ganzen Seite (Bibliothek). html ist null, wenn nichts Lesbares kam. */
  async page(
    user: AuthUser,
    url: string,
  ): Promise<{ preview: LinkPreviewDto; html: string | null; finalUrl: string }> {
    await this.limits.hit(`linkpreview:${user.id}`, 60, 60);
    try {
      const res = await this.pageHttp.get(url);
      if (isPage(res)) {
        const html = decodeBody(res.body, res.contentType);
        return { preview: { ...parseOpenGraph(html, res.url), url }, html, finalUrl: res.url };
      }
    } catch (err) {
      rethrowBlocked(err);
      this.logger.debug(`Abruf von ${new URL(url).hostname} fehlgeschlagen: ${String(err)}`);
    }
    return { preview: emptyPreview(url), html: null, finalUrl: url };
  }

  /** Rohdaten eines Bildes (Kochbuch), null wenn es nicht zu holen ist. Den Inhalt prüft der Upload. */
  async image(user: AuthUser, url: string): Promise<Buffer | null> {
    await this.limits.hit(`linkpreview:${user.id}`, 60, 60);
    try {
      const res = await this.imageHttp.get(url);
      return res.status >= 200 && res.status < 300 ? Buffer.from(res.body) : null;
    } catch (err) {
      this.logger.debug(`Bild von ${new URL(url).hostname} fehlgeschlagen: ${String(err)}`);
      return null;
    }
  }
}
