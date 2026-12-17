import { Injectable, type OnModuleInit } from '@nestjs/common';
import { syncOptionSources } from '@jotion/compute';
import { RowEventsBus } from '../common/row-events';
import { PrismaService } from '../infra/prisma.service';

/**
 * Optionen aus einer Datenbank aktuell halten: Neue, umbenannte und gelöschte Zeilen einer
 * Datenbank ändern die Optionen der Auswahl-Properties, die aus ihr übernehmen.
 * (Zeilen aus Integrationen meldet der Abgleich selbst.)
 */
@Injectable()
export class OptionSourcesListener implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: RowEventsBus,
  ) {}

  onModuleInit() {
    this.events.subscribe(async (e) => {
      if (e.kind === 'updated' && !e.changed.includes('title')) return;
      await syncOptionSources(this.prisma.client, { sourceDatabaseId: e.databaseId }, e.actorId);
    });
  }
}
