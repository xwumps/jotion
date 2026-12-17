import { Injectable } from '@nestjs/common';
import type { Page } from '@jotion/db';
import {
  SCHOOL_DATABASES,
  schoolSetupSchema,
  type MappingField,
  type SchoolDatabase,
  type SchoolSetupDto,
} from '@jotion/shared';
import { AppError, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { TemplatesService } from '../templates/templates.service';
import { IntegrationsService } from './integrations.service';
import { SCHOOL_BLUEPRINT } from './school-blueprint';

/** Feld der Quelle → Spalte (Ref im Bauplan) */
interface FieldPlan {
  source: string;
  target: string;
  ownership?: MappingField['ownership'];
  relationSource?: string;
}
interface SourcePlan {
  db: SchoolDatabase;
  fields: FieldPlan[];
}

/** Welche WebUntis-Quelle in welche Datenbank des Bereichs schreibt */
const SOURCE_PLANS: Record<string, SourcePlan> = {
  subjects: {
    db: 'subjects',
    fields: [
      { source: 'shortName', target: 'short' },
      { source: 'teachers', target: 'teacher' },
    ],
  },
  lessons: {
    db: 'lessons',
    fields: [
      { source: 'date', target: 'date' },
      { source: 'period', target: 'period' },
      { source: 'subject', target: 'subject', relationSource: 'subjects' },
      { source: 'status', target: 'status' },
      { source: 'teachers', target: 'teacher' },
      { source: 'rooms', target: 'room' },
      { source: 'originalTeachers', target: 'originalTeacher' },
      { source: 'originalRooms', target: 'originalRoom' },
      { source: 'substitutionText', target: 'substitution' },
      { source: 'info', target: 'info' },
    ],
  },
  holidays: { db: 'holidays', fields: [{ source: 'date', target: 'date' }] },
  exams: {
    db: 'exams',
    fields: [
      { source: 'date', target: 'date' },
      { source: 'subject', target: 'subject', relationSource: 'subjects' },
      { source: 'examType', target: 'type' },
      // Themen ergänzt man oft selbst: WebUntis füllt sie nur, solange sie leer sind
      { source: 'description', target: 'topics', ownership: 'local_preserve' },
    ],
  },
};

/**
 * Schul-Assistent: legt aus einer WebUntis-Verbindung den Bereich "Schule" mit sechs verknüpften
 * Datenbanken an (Fächer, Stunden, Ferien, Hausaufgaben, Klausuren, Noten) und verbindet die
 * Quellen der Verbindung mit ihren Datenbanken. Danach startet ein erster Abgleich.
 */
@Injectable()
export class SchoolService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly integrations: IntegrationsService,
    private readonly templates: TemplatesService,
    private readonly limits: RateLimitService,
  ) {}

  async setup(
    user: AuthUser,
    workspaceId: string,
    connectionId: string,
    body: unknown,
  ): Promise<SchoolSetupDto> {
    const input = parse(schoolSetupSchema, body);
    const conn = await this.integrations.get(user, workspaceId, connectionId);
    if (conn.type !== 'webuntis')
      throw new AppError(
        'validation_failed',
        'Der Bereich Schule braucht eine WebUntis-Verbindung',
      );
    await this.limits.hit(`school-setup:${user.id}`, 5, 60);
    let parent: Page | null = null;
    if (input.parentId) {
      parent = (await this.perms.requireEditablePage(user.id, input.parentId)).page;
      if (parent.workspaceId !== workspaceId || parent.kind !== 'PAGE') throw notFound('Seite');
    }
    const made = await this.templates.instantiate(
      user,
      workspaceId,
      SCHOOL_BLUEPRINT,
      parent?.id ?? null,
      parent ? parent.scope : input.scope,
    );
    const dbId = (ref: SchoolDatabase) => made.databases.get(ref)!;
    const propId = (db: SchoolDatabase, ref: string) => made.properties.get(db)!.get(ref)!;

    const databases = Object.fromEntries(SCHOOL_DATABASES.map((d) => [d, dbId(d)])) as Record<
      SchoolDatabase,
      string
    >;
    const area = await this.prisma.client.schoolArea.create({
      data: {
        workspaceId,
        pageId: made.id,
        connectionId: conn.id,
        databases,
        properties: Object.fromEntries(
          [...made.properties].map(([db, props]) => [db, Object.fromEntries(props)]),
        ),
        gradeScale: input.gradeScale,
      },
    });

    const connected: string[] = [];
    for (const source of conn.sources) {
      const plan = SOURCE_PLANS[source.remoteId];
      if (!plan) continue;
      const fields: MappingField[] = [
        { source: 'title', target: 'title', ownership: 'remote', autoCreateOptions: true },
        ...plan.fields.map((f) => ({
          source: f.source,
          target: propId(plan.db, f.target),
          ownership: f.ownership ?? ('remote' as const),
          autoCreateOptions: true,
          ...(f.relationSource ? { relationSource: f.relationSource } : {}),
        })),
      ];
      await this.integrations.updateSource(user, workspaceId, conn.id, source.id, {
        targetDatabaseId: dbId(plan.db),
        mapping: {
          fields,
          descriptionToContent: true,
          syncStatusPropertyId: propId(plan.db, 'syncStatus'),
        },
        enabled: true,
      });
      connected.push(source.remoteId);
    }
    // Erster Abgleich; schlägt er fehl, steht der Fehler wie gewohnt in den Integrationen
    await this.integrations.sync(user, workspaceId, conn.id).catch(() => undefined);
    return { areaId: area.id, pageId: made.id, databases, connectedSources: connected };
  }
}
