import { Body, Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { pushSubscriptionSchema, pushUnsubscribeSchema } from '@jotion/shared';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PushService } from './push.service';

@Controller()
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('push/key')
  key() {
    return this.push.publicKey();
  }

  @Post('push/subscriptions')
  @HttpCode(204)
  async subscribe(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    await this.push.subscribe(u, parse(pushSubscriptionSchema, body));
  }

  @Delete('push/subscriptions')
  @HttpCode(204)
  async unsubscribe(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    await this.push.unsubscribe(u, parse(pushUnsubscribeSchema, body).endpoint);
  }
}
