import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { CurrentUser, Public, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { AdminService } from './admin.service';

@Controller()
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('admin/status')
  status(@CurrentUser() u: AuthUser) {
    return this.admin.status(u);
  }

  @Post('admin/backups')
  @HttpCode(202)
  backup(@CurrentUser() u: AuthUser) {
    return this.admin.requestBackup(u);
  }

  /** 1.3.13: Update aus dem Admin-Bereich (Update-Dienst führt scripts/update.sh aus) */
  @Post('admin/update')
  @HttpCode(202)
  update(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.admin.startUpdate(u, body);
  }

  /** Sofort bei GitHub nach einem neuen Release fragen, statt auf die tägliche Prüfung zu warten */
  @Post('admin/update/check')
  @HttpCode(200)
  checkUpdate(@CurrentUser() u: AuthUser) {
    return this.admin.checkUpdate(u);
  }

  @Get('admin/users')
  users(@CurrentUser() u: AuthUser) {
    return this.admin.users(u);
  }

  @Patch('admin/users/:id')
  updateUser(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.admin.updateUser(u, id, body);
  }

  @Post('admin/users/:id/approve')
  @HttpCode(200)
  approve(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.admin.approveUser(u, id);
  }

  @Delete('admin/users/:id')
  @HttpCode(204)
  async deleteUser(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    await this.admin.deleteUser(u, id);
  }

  @Get('admin/invites')
  invites(@CurrentUser() u: AuthUser) {
    return this.admin.invites(u);
  }

  @Post('admin/invites')
  createInvite(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.admin.createInvite(u, body);
  }

  @Delete('admin/invites/:id')
  @HttpCode(204)
  async revokeInvite(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    await this.admin.revokeInvite(u, id);
  }

  @Get('admin/settings')
  settings(@CurrentUser() u: AuthUser) {
    return this.admin.settings(u);
  }

  @Patch('admin/settings')
  updateSettings(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.admin.updateSettings(u, body);
  }

  /** Prometheus (Bearer JOTION_METRICS_TOKEN) */
  @Public()
  @Get('metrics')
  async metrics(@Headers('authorization') auth: string | undefined, @Res() res: FastifyReply) {
    const text = await this.admin.metrics(auth);
    return res.header('content-type', 'text/plain; version=0.0.4; charset=utf-8').send(text);
  }
}
