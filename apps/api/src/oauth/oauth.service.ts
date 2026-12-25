import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { oauthDecisionSchema, oauthRequestSchema, type OAuthRequestDto } from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { z } from 'zod';
import { AppError, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { AuthUser } from '../common/request-context';
import { generateToken, hashToken, safeEqual } from '../common/tokens';
import { parse } from '../common/validation';
import { SERVER_ENV } from '../config/config.module';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { ApiTokensService, TOKEN_PREFIX } from '../tokens/api-tokens.service';

const REFRESH_PREFIX = 'jtr_';
const CODE_SECONDS = 60;
const ACCESS_SECONDS = 3600;
const REFRESH_MS = 90 * 86_400_000;
/** So lange nach dem Wechsel gilt ein zweiter Versuch als doppelte Anfrage, nicht als Diebstahl */
const REUSE_GRACE_MS = 30_000;
/** Programme ohne Zugang werden nach dieser Zeit vergessen */
const CLIENT_IDLE_MS = 30 * 86_400_000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Fehler im Format von RFC 6749, das Programme auswerten */
export class OAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

interface StoredCode {
  clientId: string;
  userId: string;
  redirectUri: string;
  challenge: string;
  scope: 'read' | 'write';
}

const registerSchema = z.object({
  redirect_uris: z.array(z.string().max(2000)).min(1).max(10),
  client_name: z.string().max(1000).optional(),
});
const text = z.string().min(1).max(2000);
const codeGrant = z.object({
  code: text,
  redirect_uri: text,
  client_id: z.uuid(),
  code_verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
  resource: z.string().optional(),
});
const refreshGrant = z.object({
  refresh_token: text,
  client_id: z.uuid(),
  scope: z.string().optional(),
  resource: z.string().optional(),
});

/** Nur https oder ein Programm auf dem eigenen Computer; keine Fragmente, keine Zugangsdaten */
export function validRedirectUri(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.username || u.password || uri.includes('#')) return false;
  return u.protocol === 'https:' || (u.protocol === 'http:' && LOCAL_HOSTS.has(u.hostname));
}

/**
 * OAuth 2.1 für KI-Programme wie claude.ai: selbst registrierte, öffentliche Clients, Authorization
 * Code mit PKCE, wechselnde Refresh-Tokens. Ein Zugang ist ein API-Token, das nur für den
 * MCP-Endpunkt gilt; Rechte, Limit, Liste und Widerruf laufen über dieselbe Stelle.
 */
@Injectable()
export class OAuthService {
  readonly enabled: boolean;
  private readonly origin: string;
  /** Kennung des Endpunkts, für den Tokens gelten (Audience) */
  private readonly resource: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly limits: RateLimitService,
    private readonly tokens: ApiTokensService,
    @Inject(SERVER_ENV) env: ServerEnv,
  ) {
    this.enabled = env.JOTION_MCP_OAUTH;
    this.origin = new URL(env.JOTION_PUBLIC_URL).origin;
    this.resource = `${this.origin}/api/mcp`;
  }

  /** RFC 9728 */
  resourceMetadata() {
    return {
      resource: this.resource,
      authorization_servers: [this.origin],
      scopes_supported: ['read', 'write'],
      bearer_methods_supported: ['header'],
      resource_name: 'Jotion',
    };
  }

  /** RFC 8414 */
  serverMetadata() {
    return {
      issuer: this.origin,
      authorization_endpoint: `${this.origin}/oauth/authorize`,
      token_endpoint: `${this.origin}/api/oauth/token`,
      registration_endpoint: `${this.origin}/api/oauth/register`,
      revocation_endpoint: `${this.origin}/api/oauth/revoke`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['read', 'write'],
      authorization_response_iss_parameter_supported: true,
    };
  }

  /** RFC 7591: Programm meldet sich mit Namen und Rücksprungadressen an */
  async register(ip: string, body: unknown) {
    await this.limits.hit(`oauth-register:${ip}`, 20, 3600);
    const input = registerSchema.safeParse(body);
    if (!input.success)
      throw new OAuthError('invalid_client_metadata', 'redirect_uris fehlt oder ist ungültig');
    const uris = [...new Set(input.data.redirect_uris)];
    if (!uris.every(validRedirectUri))
      throw new OAuthError(
        'invalid_redirect_uri',
        'redirect_uris müssen https verwenden oder auf localhost zeigen',
      );
    await this.prisma.client.oAuthClient.deleteMany({
      where: {
        lastUsedAt: { lt: new Date(Date.now() - CLIENT_IDLE_MS) },
        tokens: { none: {} },
      },
    });
    // Steuer- und Richtungszeichen könnten den Namen auf der Zustimmungsseite verfälschen
    const name = (input.data.client_name ?? '')
      .replace(/[\p{C}\p{Z}]+/gu, ' ')
      .trim()
      .slice(0, 80);
    const client = await this.prisma.client.oAuthClient.create({
      data: { name: name || new URL(uris[0]!).host, redirectUris: uris },
    });
    return {
      client_id: client.id,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      client_name: client.name,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  /** Angaben für die Zustimmungsseite. Bei Fehlern wird nie weitergeleitet. */
  async describe(user: AuthUser, query: unknown): Promise<OAuthRequestDto> {
    this.requireSession(user);
    const { client, request } = await this.check(query);
    const target = new URL(request.redirect_uri);
    return {
      clientName: client.name,
      redirectHost: target.host,
      local: LOCAL_HOSTS.has(target.hostname),
      readOnly:
        request.scope?.split(' ').includes('read') === true && !/\bwrite\b/.test(request.scope),
    };
  }

  async decide(user: AuthUser, body: unknown): Promise<{ redirectTo: string }> {
    this.requireSession(user);
    const input = parse(oauthDecisionSchema, body);
    const { client, request } = await this.check(input.request);
    await this.limits.hit(`oauth-consent:${user.id}`, 30, 600);
    const to = new URL(request.redirect_uri);
    if (request.state !== undefined) to.searchParams.set('state', request.state);
    to.searchParams.set('iss', this.origin);
    if (!input.allow) {
      to.searchParams.set('error', 'access_denied');
      return { redirectTo: to.href };
    }
    await this.tokens.requireRoom(user.id);
    const code = generateToken();
    const stored: StoredCode = {
      clientId: client.id,
      userId: user.id,
      redirectUri: request.redirect_uri,
      challenge: request.code_challenge,
      scope: input.scope,
    };
    await this.redis.client.set(this.codeKey(code), JSON.stringify(stored), 'EX', CODE_SECONDS);
    await this.prisma.client.oAuthClient.update({
      where: { id: client.id },
      data: { lastUsedAt: new Date() },
    });
    to.searchParams.set('code', code);
    return { redirectTo: to.href };
  }

  async token(ip: string, body: unknown) {
    await this.limits.hit(`oauth-token:${ip}`, 120, 60);
    const type = (body as { grant_type?: unknown } | null)?.grant_type;
    if (type === 'authorization_code') return this.exchange(body);
    if (type === 'refresh_token') return this.refresh(body);
    throw new OAuthError('unsupported_grant_type', 'Unbekannter grant_type');
  }

  /** RFC 7009: antwortet immer mit Erfolg, auch bei unbekannten Tokens */
  async revoke(ip: string, body: unknown): Promise<void> {
    await this.limits.hit(`oauth-token:${ip}`, 120, 60);
    const token = (body as { token?: unknown } | null)?.token;
    if (typeof token !== 'string' || !token) return;
    const h = hashToken(token);
    await this.prisma.client.apiToken.deleteMany({
      where: { clientId: { not: null }, OR: [{ tokenHash: h }, { refreshHash: h }] },
    });
  }

  private async exchange(body: unknown) {
    const input = this.grant(codeGrant, body);
    // Holen und Löschen in einem Schritt: jeder Code gilt genau einmal
    const raw = await this.redis.client.getdel(this.codeKey(input.code));
    if (!raw) {
      // Ein zweites Mal eingelöst: Der Code wurde abgefangen, den Zugang daraus beenden
      const grantId = await this.redis.client.get(this.usedKey(input.code));
      if (grantId) await this.prisma.client.apiToken.deleteMany({ where: { id: grantId } });
      throw new OAuthError('invalid_grant', 'Code ungültig oder abgelaufen');
    }
    const code = JSON.parse(raw) as StoredCode;
    const challenge = createHash('sha256').update(input.code_verifier).digest('base64url');
    if (
      code.clientId !== input.client_id ||
      code.redirectUri !== input.redirect_uri ||
      !safeEqual(challenge, code.challenge)
    )
      throw new OAuthError('invalid_grant', 'Code passt nicht zur Anfrage');
    const [user, client] = await Promise.all([
      this.prisma.client.user.findUnique({ where: { id: code.userId } }),
      this.prisma.client.oAuthClient.findUnique({ where: { id: code.clientId } }),
    ]);
    if (!user || user.disabledAt || !user.approvedAt || !client)
      throw new OAuthError('invalid_grant', 'Konto nicht verfügbar');
    const fresh = this.freshTokens();
    const row = await this.prisma.client.apiToken.create({
      data: {
        userId: user.id,
        clientId: client.id,
        name: client.name,
        prefix: TOKEN_PREFIX,
        scope: code.scope,
        ...fresh.data,
      },
    });
    await this.redis.client.set(this.usedKey(input.code), row.id, 'EX', 600);
    return this.response(fresh, code.scope);
  }

  private async refresh(body: unknown) {
    const input = this.grant(refreshGrant, body);
    const h = hashToken(input.refresh_token);
    const fresh = this.freshTokens();
    // Bedingtes Update: Bei zwei gleichzeitigen Anfragen gewinnt genau eine
    const rows = await this.prisma.client.$queryRaw<{ scope: string }[]>`
      UPDATE api_tokens t
         SET token_hash = ${fresh.data.tokenHash}, expires_at = ${fresh.data.expiresAt},
             refresh_hash = ${fresh.data.refreshHash}, refresh_expires_at = ${fresh.data.refreshExpiresAt},
             used_refresh_hashes = (array_prepend(${h}, t.used_refresh_hashes))[1:50]
        FROM users u
       WHERE t.refresh_hash = ${h} AND t.client_id = ${input.client_id}::uuid
         AND t.refresh_expires_at > now()
         AND u.id = t.user_id AND u.disabled_at IS NULL AND u.approved_at IS NOT NULL
      RETURNING t.scope`;
    if (!rows[0]) {
      // Schon eingelöst: Jemand anderes hat das Token benutzt, den ganzen Zugang widerrufen
      // (außer das Programm hat gerade selbst zweimal gefragt, dann bleibt der neue Stand gültig)
      const recent = new Date(Date.now() + REFRESH_MS - REUSE_GRACE_MS);
      await this.prisma.client.$executeRaw`
        DELETE FROM api_tokens
         WHERE client_id = ${input.client_id}::uuid AND used_refresh_hashes @> ARRAY[${h}]
           AND NOT (used_refresh_hashes[1] = ${h} AND refresh_expires_at > ${recent})`;
      throw new OAuthError('invalid_grant', 'Refresh-Token ungültig oder abgelaufen');
    }
    await this.prisma.client.oAuthClient.update({
      where: { id: input.client_id },
      data: { lastUsedAt: new Date() },
    });
    return this.response(fresh, rows[0].scope);
  }

  private freshTokens() {
    const access = `${TOKEN_PREFIX}${generateToken()}`;
    const refresh = `${REFRESH_PREFIX}${generateToken()}`;
    return {
      access,
      refresh,
      data: {
        tokenHash: hashToken(access),
        expiresAt: new Date(Date.now() + ACCESS_SECONDS * 1000),
        refreshHash: hashToken(refresh),
        refreshExpiresAt: new Date(Date.now() + REFRESH_MS),
      },
    };
  }

  private response(t: { access: string; refresh: string }, scope: string) {
    return {
      access_token: t.access,
      token_type: 'Bearer',
      expires_in: ACCESS_SECONDS,
      refresh_token: t.refresh,
      scope: scope === 'write' ? 'read write' : 'read',
    };
  }

  private grant<T extends z.ZodType<{ resource?: string }>>(schema: T, body: unknown): z.output<T> {
    const r = schema.safeParse(body);
    if (!r.success)
      throw new OAuthError(
        'invalid_request',
        `Ungültig: ${r.error.issues.map((i) => i.path.join('.')).join(', ')}`,
      );
    this.checkResource(r.data.resource);
    return r.data;
  }

  /** RFC 8707: Tokens gibt es nur für den MCP-Endpunkt dieser Instanz */
  private checkResource(resource: string | undefined): void {
    if (resource !== undefined && resource.replace(/\/$/, '') !== this.resource)
      throw new OAuthError('invalid_target', 'Unbekannte Ressource');
  }

  private async check(query: unknown) {
    const parsed = oauthRequestSchema.safeParse(query);
    if (!parsed.success)
      throw new AppError(
        'validation_failed',
        `Ungültige Anfrage: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`,
      );
    const request = parsed.data;
    const client = await this.prisma.client.oAuthClient.findUnique({
      where: { id: request.client_id },
    });
    if (!client) throw notFound('Programm');
    if (!client.redirectUris.includes(request.redirect_uri))
      throw new AppError('validation_failed', 'Die Rücksprungadresse ist nicht registriert');
    try {
      this.checkResource(request.resource);
    } catch {
      throw new AppError('validation_failed', 'Unbekannte Ressource');
    }
    return { client, request };
  }

  /** Zustimmen kann nur, wer in der Oberfläche angemeldet ist, kein Token und kein Gast */
  private requireSession(user: AuthUser): void {
    if (!this.enabled) throw notFound();
    if (user.tokenScope || user.isGuest) throw notFound();
  }

  private codeKey = (code: string) => `jotion:oauth:code:${hashToken(code)}`;
  private usedKey = (code: string) => `jotion:oauth:used:${hashToken(code)}`;
}
