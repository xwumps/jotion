import { Readable } from 'node:stream';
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
  Req,
  Res,
} from '@nestjs/common';
import {
  deleteFilesSchema,
  fileFolderSchema,
  fileListQuerySchema,
  fileZipQuerySchema,
  insertFileSchema,
  updateFileSchema,
  uploadToShelfQuerySchema,
} from '@jotion/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../common/errors';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { FilesService } from '../files/files.service';
import { ShelfService } from './shelf.service';

/** App "Dateien": Übersicht aller sichtbaren Dateien und die private Ablage. Für Gäste gesperrt. */
@Controller()
export class ShelfController {
  constructor(
    private readonly shelf: ShelfService,
    private readonly files: FilesService,
  ) {}

  @Get('workspaces/:id/files')
  list(@CurrentUser() u: AuthUser, @Param('id', UUID) ws: string, @Query() query: unknown) {
    return this.shelf.list(u, ws, parse(fileListQuerySchema, query));
  }

  @Get('workspaces/:id/files/summary')
  summary(@CurrentUser() u: AuthUser, @Param('id', UUID) ws: string) {
    return this.shelf.summary(u, ws);
  }

  @Get('workspaces/:id/files/zip')
  async zip(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) ws: string,
    @Query() query: unknown,
    @Res() res: FastifyReply,
  ) {
    const stream = await this.shelf.zip(u, ws, parse(fileZipQuerySchema, query).ids);
    return res
      .header('content-type', 'application/zip')
      .header(
        'content-disposition',
        `attachment; filename="${u.locale === 'en' ? 'Files' : 'Dateien'}.zip"`,
      )
      .header('cache-control', 'no-store')
      .send(Readable.from(stream));
  }

  @Post('workspaces/:id/files/delete')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', UUID) ws: string, @Body() body: unknown) {
    return this.shelf.remove(u, ws, parse(deleteFilesSchema, body).ids);
  }

  /** Datei ohne Seite in die eigene Ablage hochladen */
  @Post('workspaces/:id/shelf')
  async upload(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) ws: string,
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    const { folder } = parse(uploadToShelfQuerySchema, query);
    if (!req.isMultipart()) throw new AppError('bad_request', 'multipart/form-data erwartet');
    const part = await req.file({
      limits: { fileSize: this.files.maxUploadBytes + 1, files: 1 },
      throwFileSizeLimit: false,
    });
    if (!part) throw new AppError('bad_request', 'Keine Datei');
    return this.shelf.upload(u, ws, folder ?? null, part.file, part.filename);
  }

  @Patch('files/:id')
  @HttpCode(204)
  update(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.shelf.update(u, id, parse(updateFileSchema, body));
  }

  /** Hängt die Datei als Block ans Ende einer Seite */
  @Post('files/:id/insert')
  @HttpCode(204)
  insert(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.shelf.insert(u, id, parse(insertFileSchema, body).pageId);
  }

  @Post('workspaces/:id/file-folders')
  createFolder(@CurrentUser() u: AuthUser, @Param('id', UUID) ws: string, @Body() body: unknown) {
    return this.shelf.createFolder(u, ws, parse(fileFolderSchema, body).name);
  }

  @Patch('file-folders/:id')
  @HttpCode(204)
  renameFolder(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.shelf.renameFolder(u, id, parse(fileFolderSchema, body).name);
  }

  @Delete('file-folders/:id')
  @HttpCode(204)
  deleteFolder(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.shelf.deleteFolder(u, id);
  }
}
