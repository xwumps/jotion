import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ServerEnv } from '@jotion/shared/env';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../common/errors';
import { IS_PUBLIC } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { ApiTokensService, TOKEN_PREFIX } from '../tokens/api-tokens.service';
import { SessionService } from './session.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Pfade, die ein API-Token nie erreicht (Konto, Tokens, Admin, Anmeldungen bei Diensten, Assistent) */
const TOKEN_BLOCKED = [
  '/api/auth/',
  '/api/me/tokens',
  '/api/admin',
  '/api/integrations/oauth/',
  '/api/oauth/',
  '/api/assistant/',
  '/api/smart-home/connection',
];
/** Abfragen, die per POST einen Filter mitschicken, aber nichts ändern (auch für lesende Tokens) */
const READ_ONLY_POST = /^\/api\/databases\/[0-9a-f-]{36}\/(query|calculate|chart|groups)$/i;
/** KI-Programme: Der Endpunkt prüft den Umfang selbst je Werkzeug (lesende Tokens nur lesende) */
const MCP_PATH = '/api/mcp';
const ID = '[0-9a-f-]{36}';
/**
 * 1.3.8: Was Gäste über einen Freigabelink erreichen dürfen. Alles andere (Workspaces, Konto,
 * Admin, Integrationen, Suche, Export ...) bleibt gesperrt; die Seitenrechte prüft dann wie
 * immer jotion_page_level.
 */
const GUEST_ALLOWED = [
  /^GET \/api\/auth\/me$/,
  /^[A-Z]+ \/api\/share\//,
  new RegExp(`^(GET|PATCH) /api/pages/${ID}$`),
  new RegExp(`^GET /api/pages/${ID}/(content|children|backlinks|summary|synced|history(/${ID})?)$`),
  new RegExp(`^[A-Z]+ /api/pages/${ID}/comments$`),
  new RegExp(`^PUT /api/pages/${ID}/tasks/[\\w-]{1,100}$`),
  new RegExp(`^[A-Z]+ /api/comments/${ID}(/resolved)?$`),
  new RegExp(`^[A-Z]+ /api/databases/${ID}(/.*)?$`),
  new RegExp(`^GET /api/files/${ID}$`),
  new RegExp(`^POST /api/automations/${ID}/run$`),
  new RegExp(`^POST /api/workspaces/${ID}/(files|uploads|pages)$`),
  new RegExp(`^GET /api/workspaces/${ID}/members$`),
];

/** Globaler Guard: jede Route verlangt eine gültige Session, außer sie ist @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly tokens: ApiTokensService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<FastifyRequest>();
    const path = (req.url ?? '').split('?')[0]!;
    // Sagt MCP-Programmen, wie sie sich anmelden (gilt nur für Antworten mit 401)
    const challenge = (error = '') => {
      if (path !== MCP_PATH) return;
      const metadata = `${new URL(this.env.JOTION_PUBLIC_URL).origin}/.well-known/oauth-protected-resource${MCP_PATH}`;
      void ctx
        .switchToHttp()
        .getResponse<FastifyReply>()
        .header(
          'www-authenticate',
          `Bearer realm="Jotion"${error}${this.env.JOTION_MCP_OAUTH ? `, resource_metadata="${metadata}"` : ''}`,
        );
    };
    // Phase 12: API-Token im Authorization-Header (ohne Cookie)
    const auth = req.headers.authorization;
    if (auth?.startsWith(`Bearer ${TOKEN_PREFIX}`)) {
      const user = await this.tokens.authenticate(auth.slice(7).trim());
      if (!user) {
        challenge(', error="invalid_token"');
        throw new AppError('unauthenticated', 'API-Token ungültig oder abgelaufen');
      }
      // Konto, Tokens und Admin-Bereich nur mit Anmeldung in der Oberfläche
      const whoAmI = path === '/api/auth/me' && req.method === 'GET';
      if (!whoAmI && TOKEN_BLOCKED.some((p) => path.startsWith(p)))
        throw new AppError('forbidden', 'Mit einem API-Token nicht erlaubt');
      // Über OAuth erteilte Tokens gelten nur für den Endpunkt, für den sie ausgestellt sind
      if (user.mcpOnly && path !== MCP_PATH)
        throw new AppError('forbidden', 'Dieses Token gilt nur für KI-Programme (MCP)');
      const readOnly =
        SAFE_METHODS.has(req.method) ||
        (req.method === 'POST' && (path === MCP_PATH || READ_ONLY_POST.test(path)));
      if (user.tokenScope === 'read' && !readOnly)
        throw new AppError('forbidden', 'Das API-Token darf nur lesen');
      req.user = user;
      return true;
    }
    // Auch auf öffentlichen Routen den Nutzer erkennen, falls angemeldet
    const user = await this.sessions.fromCookies(req.cookies ?? {});
    if (user) req.user = user;
    if (user?.isGuest) {
      const line = `${req.method} ${path}`;
      if (!GUEST_ALLOWED.some((r) => r.test(line)))
        throw new AppError('not_found', 'Nicht gefunden');
    }
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    // MCP nur mit Token: Cookies zählen dort nicht (kein Aufruf durch fremde Webseiten)
    if (isPublic || (req.user && path !== MCP_PATH)) return true;
    challenge();
    throw new AppError('unauthenticated', 'Nicht angemeldet');
  }
}
