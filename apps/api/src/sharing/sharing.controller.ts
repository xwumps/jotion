import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { GUEST_COOKIE, SessionService } from '../auth/session.service';
import { CurrentUser, Public, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { SharingService } from './sharing.service';

const token = (t: string) => String(t).slice(0, 128);

@Controller()
export class SharingController {
  constructor(
    private readonly sharing: SharingService,
    private readonly sessions: SessionService,
  ) {}

  @Get('pages/:id/sharing')
  get(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.sharing.get(u, id);
  }

  @Put('pages/:id/permissions')
  set(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.sharing.setPermission(u, id, body);
  }

  // ---------------------------------------------------------- 1.3.9: Freigabelinks verwalten

  @Post('pages/:id/share-links')
  @HttpCode(201)
  createLink(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.sharing.createLink(u, id, body);
  }

  @Patch('share-links/:id')
  updateLink(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.sharing.updateLink(u, id, body);
  }

  @Delete('share-links/:id')
  @HttpCode(204)
  deleteLink(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.sharing.deleteLink(u, id);
  }

  @Delete('share-links/:id/guests/:userId')
  @HttpCode(204)
  removeGuest(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('userId', UUID) userId: string,
  ) {
    return this.sharing.removeGuest(u, id, userId);
  }

  // ---------------------------------------------------------- 1.3.9: Links öffnen (Gäste)

  /** Gast: geteilte Einstiegsseiten in einem Workspace (vor den Token-Routen registriert) */
  @Get('share/guest/workspaces/:id/roots')
  roots(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.sharing.guestRoots(u, id);
  }

  @Patch('share/guest/me')
  rename(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.sharing.renameGuest(u, body);
  }

  @Post('share/guest/leave')
  @HttpCode(200)
  async leave(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) reply: FastifyReply) {
    await this.sharing.leave(u);
    void reply.clearCookie(GUEST_COOKIE, { path: '/' });
    return { ok: true };
  }

  /** Öffentlich: Vorschau eines Links (Titel und Stufe, keine Inhalte) */
  @Public()
  @Get('share/:token')
  info(@Req() req: FastifyRequest, @Param('token') t: string) {
    return this.sharing.info(req.user, token(t));
  }

  /** Öffentlich: Link öffnen; ohne Gast-Cookie wird ein Gast angelegt */
  @Public()
  @Post('share/:token/join')
  @HttpCode(200)
  async join(
    @Req() req: FastifyRequest,
    @Param('token') t: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { result, sessionToken } = await this.sharing.join(req.user, token(t), body, {
      userAgent: req.headers['user-agent'],
      ip: req.ip,
    });
    if (sessionToken)
      void reply.setCookie(GUEST_COOKIE, sessionToken, this.sessions.cookieOptions());
    return result;
  }
}
