import { Inject, Injectable } from '@nestjs/common';
import type { Feedback } from '@jotion/db';
import type {
  FeedbackDto,
  FeedbackKind,
  createFeedbackSchema,
  updateFeedbackSchema,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import type { z } from 'zod';
import { forbidden, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { AuthUser } from '../common/request-context';
import { SERVER_ENV } from '../config/config.module';
import { PrismaService } from '../infra/prisma.service';
import { API_VERSION } from '../version';

const KIND_LABEL: Record<FeedbackKind, string> = { SUGGESTION: 'Vorschlag', PROBLEM: 'Problem' };

/**
 * 1.2: Feedback aus Jotion heraus. Jede angemeldete Person kann Vorschläge und Probleme senden,
 * Instanz-Admins sehen sie im Admin-Bereich und öffnen daraus ein vorausgefülltes GitHub-Issue.
 * Das Issue ist öffentlich und enthält deshalb weder Name noch E-Mail noch Seitenpfad.
 */
@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async create(
    user: AuthUser,
    input: z.output<typeof createFeedbackSchema>,
    userAgent: string | undefined,
  ): Promise<{ id: string }> {
    if (user.tokenScope) throw forbidden('Feedback nur aus der Oberfläche');
    await this.rateLimit.hit(`feedback:user:${user.id}`, 20, 60 * 60);
    const row = await this.prisma.client.feedback.create({
      data: {
        kind: input.kind,
        text: input.text,
        path: input.path ?? null,
        appVersion: API_VERSION,
        browser: describeBrowser(userAgent),
        userId: user.id,
      },
    });
    return { id: row.id };
  }

  async list(user: AuthUser, status: 'open' | 'done'): Promise<FeedbackDto[]> {
    this.requireAdmin(user);
    const rows = await this.prisma.client.feedback.findMany({
      where: { doneAt: status === 'open' ? null : { not: null } },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => this.toDto(r));
  }

  async update(
    user: AuthUser,
    id: string,
    input: z.output<typeof updateFeedbackSchema>,
  ): Promise<FeedbackDto> {
    this.requireAdmin(user);
    const existing = await this.prisma.client.feedback.findUnique({ where: { id } });
    if (!existing) throw notFound('Feedback');
    const row = await this.prisma.client.feedback.update({
      where: { id },
      data: { doneAt: input.done ? (existing.doneAt ?? new Date()) : null },
      include: { user: { select: { name: true, email: true } } },
    });
    return this.toDto(row);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    this.requireAdmin(user);
    const res = await this.prisma.client.feedback.deleteMany({ where: { id } });
    if (!res.count) throw notFound('Feedback');
  }

  private requireAdmin(user: AuthUser) {
    if (!user.isAdmin || user.tokenScope) throw forbidden('Nur für Admins dieser Jotion-Instanz');
  }

  private toDto(r: Feedback & { user: { name: string; email: string } | null }): FeedbackDto {
    return {
      id: r.id,
      kind: r.kind,
      text: r.text,
      path: r.path,
      appVersion: r.appVersion,
      browser: r.browser,
      user: r.user,
      createdAt: r.createdAt.toISOString(),
      doneAt: r.doneAt?.toISOString() ?? null,
      issueUrl: issueUrl(this.env.JOTION_UPDATE_REPO, r),
    };
  }
}

/** Vorausgefülltes Issue: Text, Art, Version, Browser. Bewusst ohne Name, E-Mail und Pfad. */
export function issueUrl(
  repo: string,
  r: Pick<Feedback, 'kind' | 'text' | 'appVersion' | 'browser'>,
): string {
  const firstLine = r.text.split('\n')[0]!.trim();
  const title = `[${KIND_LABEL[r.kind]}] ${firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine}`;
  const body = [
    r.text.length > 3000 ? `${r.text.slice(0, 3000)}\n\n(gekürzt)` : r.text,
    '',
    '---',
    `- Art: ${KIND_LABEL[r.kind]}`,
    `- Jotion-Version: ${r.appVersion}`,
    ...(r.browser ? [`- Browser: ${r.browser}`] : []),
    '',
    '_Über das Feedback in Jotion erstellt._',
  ].join('\n');
  const q = new URLSearchParams({ title, body, labels: 'feedback' });
  return `https://github.com/${repo}/issues/new?${q.toString()}`;
}

/** Grobe Browserangabe aus dem User-Agent, z. B. "Safari auf iPhone". */
export function describeBrowser(ua: string | undefined): string | null {
  if (!ua) return null;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\/|FxiOS/.test(ua)
      ? 'Firefox'
      : /SamsungBrowser/.test(ua)
        ? 'Samsung Internet'
        : /Chrome\/|CriOS/.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Unbekannter Browser';
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  return os ? `${browser} auf ${os}` : browser;
}
