import { Body, Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { notFound } from '../common/errors';
import { clientIp, CurrentUser, Public, type AuthUser } from '../common/request-context';
import { OAuthError, OAuthService } from './oauth.service';

/** Metadaten unter /.well-known (ohne /api, siehe main.ts und Reverse Proxy) */
@Controller('.well-known')
@Public()
export class WellKnownController {
  constructor(private readonly oauth: OAuthService) {}

  @Get(['oauth-protected-resource', 'oauth-protected-resource/api/mcp'])
  resource(@Res({ passthrough: true }) res: FastifyReply) {
    return this.answer(res, () => this.oauth.resourceMetadata());
  }

  @Get('oauth-authorization-server')
  server(@Res({ passthrough: true }) res: FastifyReply) {
    return this.answer(res, () => this.oauth.serverMetadata());
  }

  private answer<T>(res: FastifyReply, fn: () => T): T {
    if (!this.oauth.enabled) throw notFound();
    // Öffentliche Angaben, auch für Programme im Browser
    void res.header('access-control-allow-origin', '*').header('cache-control', 'max-age=300');
    return fn();
  }
}

@Controller('oauth')
export class OAuthController {
  constructor(private readonly oauth: OAuthService) {}

  @Get('authorize')
  describe(@CurrentUser() u: AuthUser, @Query() query: unknown) {
    return this.oauth.describe(u, query);
  }

  /** Entscheidung auf der Zustimmungsseite (Sitzungs-Cookie, eigener Origin) */
  @Post('authorize')
  @HttpCode(200)
  decide(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.oauth.decide(u, body);
  }

  @Post('register')
  @Public()
  register(@Req() req: FastifyRequest, @Body() body: unknown, @Res() res: FastifyReply) {
    return this.reply(res, 201, () => this.oauth.register(clientIp(req), body));
  }

  @Post('token')
  @Public()
  token(@Req() req: FastifyRequest, @Body() body: unknown, @Res() res: FastifyReply) {
    return this.reply(res, 200, () => this.oauth.token(clientIp(req), body));
  }

  @Post('revoke')
  @Public()
  revoke(@Req() req: FastifyRequest, @Body() body: unknown, @Res() res: FastifyReply) {
    return this.reply(res, 200, async () => {
      await this.oauth.revoke(clientIp(req), body);
      return {};
    });
  }

  private async reply(res: FastifyReply, status: number, fn: () => Promise<object>): Promise<void> {
    if (!this.oauth.enabled) throw notFound();
    void res.header('cache-control', 'no-store').header('pragma', 'no-cache');
    try {
      const body = await fn();
      await res.status(status).send(body);
    } catch (e) {
      if (!(e instanceof OAuthError)) throw e;
      await res.status(e.status).send({ error: e.code, error_description: e.message });
    }
  }
}
