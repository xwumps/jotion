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
  Query,
  Res,
} from '@nestjs/common';
import type { AiStreamEvent } from '@jotion/shared';
import type { FastifyReply } from 'fastify';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { AssistantService, type AiRun } from './assistant.service';
import { AiProvidersService } from './providers.service';

const HEARTBEAT_MS = 15_000;

/**
 * KI-Assistent. Nur mit Anmeldung in der Oberfläche: API-Tokens und Gäste sperrt der AuthGuard,
 * damit niemand Vorschläge annimmt oder Guthaben verbraucht, ohne davorzusitzen.
 */
@Controller('assistant')
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly providers: AiProvidersService,
  ) {}

  @Get('status')
  status(@CurrentUser() u: AuthUser) {
    return this.providers.status(u);
  }

  @Put('provider')
  saveOwn(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.providers.saveOwn(u, body);
  }

  @Delete('provider')
  @HttpCode(204)
  removeOwn(@CurrentUser() u: AuthUser) {
    return this.providers.removeOwn(u);
  }

  @Get('shared-provider')
  shared(@CurrentUser() u: AuthUser) {
    return this.providers.shared(u);
  }

  @Put('shared-provider')
  saveShared(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.providers.saveShared(u, body);
  }

  @Delete('shared-provider')
  @HttpCode(204)
  removeShared(@CurrentUser() u: AuthUser) {
    return this.providers.removeShared(u);
  }

  @Post('models')
  @HttpCode(200)
  models(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.providers.models(u, body);
  }

  @Get('chats')
  chats(@CurrentUser() u: AuthUser, @Query('workspace', UUID) workspaceId: string) {
    return this.assistant.chats(u, workspaceId);
  }

  @Post('chats')
  createChat(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.assistant.createChat(u, body);
  }

  @Get('chats/:id')
  chat(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.assistant.chat(u, id);
  }

  @Patch('chats/:id')
  rename(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.assistant.rename(u, id, body);
  }

  @Delete('chats/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.assistant.remove(u, id);
  }

  /** Nachricht senden; die Antwort kommt als Server-Sent Events (AiStreamEvent) */
  @Post('chats/:id/messages')
  async send(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Body() body: unknown,
    @Res() reply: FastifyReply,
  ) {
    await stream(reply, await this.assistant.send(u, id, body));
  }

  @Post('chats/:id/regenerate')
  async regenerate(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Res() reply: FastifyReply,
  ) {
    await stream(reply, await this.assistant.regenerate(u, id));
  }

  /** Anhalten; hängt nicht daran, ob ein Proxy das Schließen der Verbindung weitergibt */
  @Post('chats/:id/stop')
  @HttpCode(204)
  stop(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.assistant.stop(u, id);
  }

  /** Schreibhilfe: Text verbessern, übersetzen, zusammenfassen, Karteikarten */
  @Post('write')
  async write(@CurrentUser() u: AuthUser, @Body() body: unknown, @Res() reply: FastifyReply) {
    await stream(reply, await this.assistant.write(u, body));
  }

  @Post('actions/:id')
  @HttpCode(200)
  decide(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.assistant.decide(u, id, body);
  }
}

/** Schließt der Browser die Verbindung (Anhalten), endet auch die Anfrage beim Anbieter */
async function stream(reply: FastifyReply, run: AiRun): Promise<void> {
  reply.hijack();
  const res = reply.raw;
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  res.on('error', () => abort.abort());
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.write(': ok\n\n');
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
  const emit = (event: AiStreamEvent) => {
    if (!res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  try {
    await run(emit, abort.signal);
  } catch {
    emit({ type: 'error', reason: 'other', message: 'Interner Fehler' });
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}
