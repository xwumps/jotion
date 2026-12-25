import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { SmartHomeService } from './smart-home.service';

/** Zuhause: gehört der angemeldeten Person, daher ohne Workspace in der Adresse */
@Controller('smart-home')
export class SmartHomeController {
  constructor(private readonly home: SmartHomeService) {}

  @Get()
  get(@CurrentUser() u: AuthUser) {
    return this.home.get(u);
  }

  @Put('connection')
  @HttpCode(204)
  connect(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.home.connect(u, body);
  }

  @Delete('connection')
  @HttpCode(204)
  disconnect(@CurrentUser() u: AuthUser) {
    return this.home.disconnect(u);
  }

  /** Alle Geräte aus Home Assistant zum Auswählen */
  @Get('catalog')
  catalog(@CurrentUser() u: AuthUser) {
    return this.home.catalog(u);
  }

  @Get('history')
  history(@CurrentUser() u: AuthUser) {
    return this.home.history(u);
  }

  @Put('entities')
  @HttpCode(204)
  select(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.home.select(u, body);
  }

  @Post('entities/:entityId/action')
  @HttpCode(204)
  act(@CurrentUser() u: AuthUser, @Param('entityId') id: string, @Body() body: unknown) {
    return this.home.act(u, id, body);
  }

  @Put('focus')
  @HttpCode(204)
  setFocus(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.home.setFocus(u, body);
  }

  /** Der Fokus-Timer meldet Beginn oder Ende einer Fokus-Phase */
  @Post('focus/run')
  @HttpCode(204)
  runFocus(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.home.runFocus(u, body);
  }
}
