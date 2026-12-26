import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { ContactsService } from './contacts.service';

@Controller()
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get('workspaces/:id/contacts')
  list(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.contacts.list(u, id);
  }

  @Get('workspaces/:id/contacts/birthdays')
  birthdays(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.contacts.birthdays(u, id);
  }

  /** Alle Kontakte als vCard, mit ?contact= nur einer */
  @Get('workspaces/:id/contacts/export')
  async export(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Res({ passthrough: true }) res: FastifyReply,
    @Query('contact') contact?: string,
  ) {
    const vcf = await this.contacts.export(u, id, contact);
    // Erst danach: Fehler gehen als JSON hinaus
    void res.headers({
      'content-type': 'text/vcard; charset=utf-8',
      'content-disposition': 'attachment; filename="jotion.vcf"',
      'cache-control': 'no-store',
    });
    return vcf;
  }

  @Post('workspaces/:id/contacts')
  create(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.contacts.create(u, id, body);
  }

  @Post('workspaces/:id/contacts/import')
  @HttpCode(200)
  import(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.contacts.import(u, id, body);
  }

  @Get('contacts/:id')
  get(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.contacts.get(u, id);
  }

  @Patch('contacts/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.contacts.update(u, id, body);
  }

  @Delete('contacts/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.contacts.remove(u, id);
  }
}
