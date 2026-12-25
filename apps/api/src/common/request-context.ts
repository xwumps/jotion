import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  locale: string | null;
  sessionId: string;
  /** Phase 12: Instanz-Admin */
  isAdmin?: boolean;
  /** Phase 12: Anmeldung über ein API-Token (read: nur lesend) */
  tokenScope?: 'read' | 'write';
  /** Zugang über OAuth: gilt nur für den MCP-Endpunkt */
  mcpOnly?: boolean;
  /** 1.3.8: Gast über einen Freigabelink (kein Konto, sieht nur geteilte Seiten) */
  isGuest?: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export const IS_PUBLIC = 'jotion:isPublic';
/** Route ohne Anmeldung erreichbar. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Der angemeldete Nutzer (vom AuthGuard gesetzt). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<FastifyRequest>();
  return req.user!;
});

export function clientIp(req: FastifyRequest): string {
  return req.ip;
}
