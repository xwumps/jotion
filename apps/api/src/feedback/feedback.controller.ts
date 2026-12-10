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
} from '@nestjs/common';
import { createFeedbackSchema, updateFeedbackSchema } from '@jotion/shared';
import type { FastifyRequest } from 'fastify';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { FeedbackService } from './feedback.service';

@Controller()
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Post('feedback')
  @HttpCode(201)
  create(@CurrentUser() u: AuthUser, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.feedback.create(u, parse(createFeedbackSchema, body), req.headers['user-agent']);
  }

  @Get('admin/feedback')
  list(@CurrentUser() u: AuthUser, @Query('status') status?: string) {
    return this.feedback.list(u, status === 'done' ? 'done' : 'open');
  }

  @Patch('admin/feedback/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.feedback.update(u, id, parse(updateFeedbackSchema, body));
  }

  @Delete('admin/feedback/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.feedback.remove(u, id);
  }
}
