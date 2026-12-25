import { Body, Controller, HttpCode, Param, Put } from '@nestjs/common';
import { setTaskCheckedSchema, setTaskDateSchema } from '@jotion/shared';
import { z } from 'zod';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { forbidden, notFound } from '../common/errors';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { PermissionService } from '../permissions/permission.service';
import { CollabService } from './collab.service';

const blockIdSchema = z.string().regex(/^[\w-]{1,100}$/);

/** 1.3.9: To-dos abhaken ohne Schreibrecht im Editor (Stufe "interagieren"). */
@Controller()
export class TasksController {
  constructor(
    private readonly perms: PermissionService,
    private readonly collab: CollabService,
  ) {}

  @Put('pages/:id/tasks/:blockId')
  @HttpCode(204)
  async setChecked(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('blockId') blockId: string,
    @Body() body: unknown,
  ): Promise<void> {
    const block = parse(blockIdSchema, blockId);
    const { checked } = parse(setTaskCheckedSchema, body);
    const { page } = await this.perms.requirePage(u.id, id, { level: 'interact' });
    if ((page.settings as { locked?: boolean } | null)?.locked)
      throw forbidden('Seite ist gesperrt');
    if (!(await this.collab.setTaskChecked(id, block, checked, u.id))) throw notFound('To-do');
  }

  /** "Mein Tag": Datumserwähnung in einem To-do auf einen anderen Tag legen (ab "bearbeiten") */
  @Put('pages/:id/tasks/:blockId/date')
  @HttpCode(204)
  async setDate(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('blockId') blockId: string,
    @Body() body: unknown,
  ): Promise<void> {
    const block = parse(blockIdSchema, blockId);
    const { from, to } = parse(setTaskDateSchema, body);
    const { page } = await this.perms.requireEditablePage(u.id, id);
    if ((page.settings as { locked?: boolean } | null)?.locked)
      throw forbidden('Seite ist gesperrt');
    if (!(await this.collab.setTaskDate(id, block, from, to, u.id))) throw notFound('To-do');
  }
}
