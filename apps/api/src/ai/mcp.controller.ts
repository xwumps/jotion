import { Body, Controller, Delete, Get, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../common/errors';
import { CurrentUser, Public, type AuthUser } from '../common/request-context';
import { McpService } from './mcp.service';

/** Header, die das Protokoll auswertet; Anmeldung und Cookies bleiben draußen */
const FORWARD = ['accept', 'content-type', 'host', 'origin', 'user-agent'];

/**
 * Endpunkt für KI-Programme (MCP). Nur mit API-Token: Eine Anmeldung über Cookies gilt hier nicht,
 * damit keine fremde Webseite im Namen des Nutzers Werkzeuge aufrufen kann.
 */
@Controller('mcp')
export class McpController {
  constructor(private readonly mcp: McpService) {}

  @Post()
  async handle(
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
    @Body() body: unknown,
    @Res() res: FastifyReply,
  ): Promise<void> {
    if (!user.tokenScope) throw new AppError('unauthenticated', 'Bitte ein API-Token mitsenden');
    const headers = new Headers();
    for (const [name, v] of Object.entries(req.headers))
      if (typeof v === 'string' && (FORWARD.includes(name) || name.startsWith('mcp-')))
        headers.set(name, v);
    const out = await this.mcp.handle(
      user,
      new Request(`http://${req.host}/api/mcp`, { method: 'POST', headers }),
      body,
    );
    void res.status(out.status);
    out.headers.forEach((v, k) => void res.header(k, v));
    void res.header('cache-control', 'no-store');
    await res.send(await out.text());
  }

  /** Kein eigener Ereignisstrom und keine Sitzungen: GET und DELETE gibt es nicht */
  @Get()
  @Public()
  noStream(@Res() res: FastifyReply): void {
    this.notAllowed(res);
  }

  @Delete()
  @Public()
  noSession(@Res() res: FastifyReply): void {
    this.notAllowed(res);
  }

  private notAllowed(res: FastifyReply): void {
    void res
      .status(405)
      .header('allow', 'POST')
      .send({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  }
}
