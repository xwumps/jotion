import type { PrismaClient } from '@jotion/db';
import { SYSTEM_JOBS } from '@jotion/shared';
import type { Job } from 'bullmq';
import type { Redis } from 'ioredis';
import { writeHeartbeat } from '../heartbeat';
import { runMaintenance } from './maintenance';
import type { PushSender } from './push';
import { runReminders } from './reminders';
import { runSchoolNotices } from './school';
import { runSchoolEvening } from './school-evening';

/** Verarbeitet Jobs der System-Queue. Weitere Queues (Sync, Automations) folgen phasenweise. */
export function createSystemProcessor(
  redis: Redis,
  db?: PrismaClient,
  filesDir?: string,
  push?: PushSender,
  timeZone = 'UTC',
) {
  return async (job: Job): Promise<unknown> => {
    switch (job.name) {
      case SYSTEM_JOBS.heartbeat:
        return writeHeartbeat(redis);
      case SYSTEM_JOBS.maintenance:
        if (!db) throw new Error('Datenbank nicht verfügbar');
        return runMaintenance(db, new Date(), { filesDir });
      case SYSTEM_JOBS.reminders:
        if (!db) throw new Error('Datenbank nicht verfügbar');
        return runReminders(db, new Date(), push);
      case SYSTEM_JOBS.schoolNotices:
        if (!db) throw new Error('Datenbank nicht verfügbar');
        return {
          ...(await runSchoolNotices(db, new Date(), push, timeZone)),
          evening: push ? await runSchoolEvening(db, new Date(), push, timeZone) : null,
        };
      default:
        throw new Error(`Unbekannter Job: ${job.name}`);
    }
  };
}
