import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Res } from '@nestjs/common';
import {
  appendMarkdownSchema,
  replaceMarkdownSchema,
  type AiMemoryDto,
  type PageMarkdownDto,
} from '@jotion/shared';
import type { FastifyReply } from 'fastify';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { MemoryService } from './memory.service';
import { PageMarkdownService } from './page-markdown.service';

/** Seiteninhalt als Markdown für Skripte, dazu das KI-Gedächtnis für die Oberfläche. */
@Controller()
export class MarkdownController {
  constructor(
    private readonly markdown: PageMarkdownService,
    private readonly memory: MemoryService,
  ) {}

  /** JSON, mit "Accept: text/markdown" nur der Text samt Titelzeile */
  @Get('pages/:id/markdown')
  async read(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Headers('accept') accept: string | undefined,
    @Res({ passthrough: true }) res: FastifyReply,
  ): Promise<PageMarkdownDto | string> {
    const { synced: _, ...page } = await this.markdown.read(u, id);
    void res.header('cache-control', 'no-store').header('vary', 'accept');
    if (!accept?.includes('text/markdown')) return page;
    void res
      .header('content-type', 'text/markdown; charset=utf-8')
      .header('x-content-type-options', 'nosniff');
    return `# ${page.title || 'Ohne Titel'}\n\n${page.markdown}\n`;
  }

  @Post('pages/:id/markdown')
  @HttpCode(200)
  async append(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    await this.markdown.append(u, id, parse(appendMarkdownSchema, body).markdown);
    return this.result(u, id);
  }

  @Patch('pages/:id/markdown')
  async replace(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    const { oldText, newText } = parse(replaceMarkdownSchema, body);
    await this.markdown.replace(u, id, oldText, newText);
    return this.result(u, id);
  }

  @Get('workspaces/:id/ai-memory')
  overview(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string): Promise<AiMemoryDto> {
    return this.memory.overview(u, id);
  }

  /** Legt die Seite "KI-Gedächtnis" an, falls es sie noch nicht gibt */
  @Post('workspaces/:id/ai-memory')
  @HttpCode(200)
  async create(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string): Promise<AiMemoryDto> {
    await this.memory.ensure(u, id);
    return this.memory.overview(u, id);
  }

  private async result(u: AuthUser, id: string): Promise<PageMarkdownDto> {
    const { synced: _, ...page } = await this.markdown.read(u, id);
    return page;
  }
}
