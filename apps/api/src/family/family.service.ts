import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type FamilyChore,
  type FamilyEvent,
  type FamilyNote,
  type FamilyReward,
} from '@jotion/db';
import {
  checkFamilyChoreSchema,
  choreFor,
  eventOn,
  FAMILY_PARTS,
  familyChoreSchema,
  familyEventSchema,
  familyNoteSchema,
  familyPersonSchema,
  familyRangeSchema,
  familyRewardSchema,
  MAX_FAMILY_CHORES,
  MAX_FAMILY_EVENTS,
  MAX_FAMILY_NOTES,
  MAX_FAMILY_PEOPLE,
  MAX_FAMILY_REWARDS,
  redeemFamilyRewardSchema,
  skipFamilyEventSchema,
  type ContactColor,
  type FamilyChoreDto,
  type FamilyDto,
  type FamilyEventDto,
  type FamilyNoteDto,
  type FamilyPart,
  type FamilyRepeat,
  type FamilyRewardDto,
  type FamilyTurn,
  type PageIcon,
} from '@jotion/shared';
import type { z } from 'zod';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { recordEvent } from '../events/outbox';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

type Tx = Prisma.TransactionClient;

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);
const json = (v: unknown) => (v === null ? Prisma.DbNull : (v as Prisma.InputJsonValue));

const LIMITS: Record<FamilyPart, number> = {
  people: MAX_FAMILY_PEOPLE,
  events: MAX_FAMILY_EVENTS,
  chores: MAX_FAMILY_CHORES,
  rewards: MAX_FAMILY_REWARDS,
  notes: MAX_FAMILY_NOTES,
};
/** So lange steht eine erledigte einmalige Aufgabe noch im Plan */
const KEEP_DONE_DAYS = 60;

/** Der Planer gehört dem Workspace: Jedes Mitglied sieht und ändert alles. */
@Injectable()
export class FamilyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  async get(user: AuthUser, workspaceId: string, query: unknown): Promise<FamilyDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const range = parse(familyRangeSchema, query);
    const [from, to] = [toDate(range.from), toDate(range.to)];
    const db = this.prisma.client;
    const where = { workspaceId };
    const byAge = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];
    const [people, events, chores, rewards, notes, redeemed, earned, spent] = await Promise.all([
      db.familyPerson.findMany({ where, orderBy: byAge }),
      db.familyEvent.findMany({
        where: {
          ...where,
          day: { lte: to },
          OR: [
            { repeat: 'none', endDay: null, day: { gte: from } },
            { repeat: 'none', endDay: { gte: from } },
            { repeat: { not: 'none' }, OR: [{ until: null }, { until: { gte: from } }] },
          ],
        },
        orderBy: [{ day: 'asc' }, ...byAge],
      }),
      db.familyChore.findMany({
        where: {
          ...where,
          archivedAt: null,
          // Einmaliges fällt weg, wenn es lange vorbei und erledigt ist
          OR: [
            { weekdays: { isEmpty: false } },
            { startDay: { gte: new Date(from.getTime() - KEEP_DONE_DAYS * 86_400_000) } },
            { checks: { none: {} } },
          ],
        },
        orderBy: byAge,
      }),
      db.familyReward.findMany({ where, orderBy: [{ cost: 'asc' }, ...byAge] }),
      db.familyNote.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
      db.familyRedemption.findMany({ where, orderBy: { createdAt: 'desc' }, take: 10 }),
      db.familyCheck.groupBy({
        by: ['personId'],
        where: { person: where },
        _sum: { stars: true },
      }),
      db.familyRedemption.groupBy({ by: ['personId'], where, _sum: { cost: true } }),
    ]);
    const checks = await db.familyCheck.findMany({
      where: {
        choreId: { in: chores.map((c) => c.id) },
        OR: [{ day: { gte: from, lte: to } }, { chore: { weekdays: { isEmpty: true } } }],
      },
      orderBy: [{ day: 'asc' }, { choreId: 'asc' }, { personId: 'asc' }],
    });
    const stars = (id: string) =>
      (earned.find((e) => e.personId === id)?._sum.stars ?? 0) -
      (spent.find((s) => s.personId === id)?._sum.cost ?? 0);
    return {
      people: people.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color as ContactColor,
        icon: p.icon as PageIcon | null,
        userId: p.userId,
        stars: stars(p.id),
      })),
      events: events.map(eventDto),
      chores: chores.map(choreDto),
      checks: checks.map((c) => ({ choreId: c.choreId, personId: c.personId, day: toDay(c.day) })),
      rewards: rewards.map(rewardDto),
      redeemed: redeemed.map((r) => ({
        id: r.id,
        personId: r.personId,
        title: r.title,
        cost: r.cost,
        at: r.createdAt.toISOString(),
      })),
      notes: notes.map(noteDto),
    };
  }

  async create(
    user: AuthUser,
    workspaceId: string,
    name: string,
    body: unknown,
  ): Promise<{ id: string }> {
    const part = partOf(name);
    await this.perms.requireMember(user.id, workspaceId);
    return this.write(user, workspaceId, async (tx) => {
      await this.requireSpace(tx, workspaceId, part);
      const select = { id: true };
      switch (part) {
        case 'people': {
          const data = await this.person(tx, workspaceId, body);
          return tx.familyPerson.create({ data: { workspaceId, ...data }, select });
        }
        case 'events': {
          const data = await this.event(tx, workspaceId, parse(familyEventSchema, body));
          return tx.familyEvent.create({ data: { workspaceId, ...data }, select });
        }
        case 'chores': {
          const data = await this.chore(tx, workspaceId, body);
          return tx.familyChore.create({ data: { workspaceId, ...data }, select });
        }
        case 'rewards':
          return tx.familyReward.create({ data: { workspaceId, ...reward(body) }, select });
        case 'notes': {
          const data = await this.note(tx, workspaceId, body);
          return tx.familyNote.create({ data: { workspaceId, ...data }, select });
        }
      }
    });
  }

  async update(user: AuthUser, name: string, id: string, body: unknown): Promise<void> {
    const part = partOf(name);
    const { workspaceId } = await this.own(user, part, id);
    const where = { id };
    await this.write(user, workspaceId, async (tx): Promise<unknown> => {
      switch (part) {
        case 'people':
          return tx.familyPerson.update({ where, data: await this.person(tx, workspaceId, body) });
        case 'events': {
          const input = parse(familyEventSchema, body);
          return tx.familyEvent.update({ where, data: await this.event(tx, workspaceId, input) });
        }
        case 'chores':
          return tx.familyChore.update({ where, data: await this.chore(tx, workspaceId, body) });
        case 'rewards':
          return tx.familyReward.update({ where, data: reward(body) });
        case 'notes':
          return tx.familyNote.update({ where, data: await this.note(tx, workspaceId, body) });
      }
    });
  }

  async remove(user: AuthUser, name: string, id: string): Promise<void> {
    const part = partOf(name);
    const { workspaceId } = await this.own(user, part, id);
    const where = { id };
    await this.write(user, workspaceId, async (tx): Promise<unknown> => {
      switch (part) {
        case 'people':
          // Was nur diese Person betrifft, geht mit: ohne Person hieße es sonst "für alle"
          await tx.familyEvent.deleteMany({ where: { workspaceId, personIds: { equals: [id] } } });
          await tx.familyChore.updateMany({
            where: { workspaceId, personIds: { equals: [id] } },
            data: { archivedAt: new Date() },
          });
          await tx.$executeRaw`UPDATE family_events SET person_ids = array_remove(person_ids, ${id}::uuid)
            WHERE workspace_id = ${workspaceId}::uuid AND ${id}::uuid = ANY(person_ids)`;
          await tx.$executeRaw`UPDATE family_chores SET person_ids = array_remove(person_ids, ${id}::uuid)
            WHERE workspace_id = ${workspaceId}::uuid AND ${id}::uuid = ANY(person_ids)`;
          return tx.familyPerson.deleteMany({ where });
        case 'events':
          return tx.familyEvent.deleteMany({ where });
        case 'chores':
          return tx.familyChore.updateMany({ where, data: { archivedAt: new Date() } });
        case 'rewards':
          return tx.familyReward.deleteMany({ where });
        case 'notes':
          return tx.familyNote.deleteMany({ where });
      }
    });
  }

  async skip(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { day, instead } = parse(skipFamilyEventSchema, body);
    const { workspaceId } = await this.own(user, 'events', id);
    await this.write(user, workspaceId, async (tx) => {
      const event = await tx.familyEvent.findUnique({ where: { id } });
      if (!event) throw notFound('Termin');
      if (event.repeat === 'none' || !eventOn(eventDto(event), day))
        throw new AppError('validation_failed', 'An diesem Tag findet der Termin nicht statt');
      await tx.familyEvent.update({ where: { id }, data: { skipped: { push: toDate(day) } } });
      if (!instead) return;
      await this.requireSpace(tx, workspaceId, 'events');
      const data = await this.event(tx, workspaceId, instead);
      await tx.familyEvent.create({ data: { workspaceId, ...data } });
    });
  }

  /** Abhaken darf auch, wer einspringt. Nur bei "alle" hat jede Person ihr eigenes Häkchen. */
  async check(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { personId, day, done } = parse(checkFamilyChoreSchema, body);
    const { workspaceId } = await this.own(user, 'chores', id);
    await this.write(user, workspaceId, async (tx) => {
      // Gesperrt, damit zwei gleichzeitige Häkchen nicht doppelt Sterne bringen
      await tx.$queryRaw`SELECT 1 FROM family_chores WHERE id = ${id}::uuid FOR UPDATE`;
      const chore = await tx.familyChore.findUniqueOrThrow({ where: { id } });
      await this.requirePeople(tx, workspaceId, [personId]);
      const persons = choreFor(choreDto(chore), day);
      if (!persons)
        throw new AppError('validation_failed', 'An diesem Tag ist die Aufgabe nicht dran');
      const each = chore.turn === 'each' && persons.length > 1;
      if (each && !persons.includes(personId))
        throw new AppError('validation_failed', 'Diese Person hat die Aufgabe nicht');
      const at = { choreId: id, day: toDate(day), ...(each && { personId }) };
      const old = await tx.familyCheck.findFirst({ where: at });
      if (done && old?.personId === personId) return;
      await tx.familyCheck.deleteMany({ where: at });
      if (done) await tx.familyCheck.create({ data: { ...at, personId, stars: chore.stars } });
    });
  }

  async redeem(user: AuthUser, id: string, body: unknown): Promise<{ id: string }> {
    const { personId } = parse(redeemFamilyRewardSchema, body);
    const { workspaceId } = await this.own(user, 'rewards', id);
    return this.write(user, workspaceId, async (tx) => {
      await this.requirePeople(tx, workspaceId, [personId]);
      // Gesperrt, damit dieselben Sterne nicht zweimal ausgegeben werden
      await tx.$queryRaw`SELECT 1 FROM family_people WHERE id = ${personId}::uuid FOR UPDATE`;
      const { title, cost } = await tx.familyReward.findUniqueOrThrow({ where: { id } });
      const where = { personId };
      const earned = await tx.familyCheck.aggregate({ where, _sum: { stars: true } });
      const spent = await tx.familyRedemption.aggregate({ where, _sum: { cost: true } });
      if ((earned._sum.stars ?? 0) - (spent._sum.cost ?? 0) < cost)
        throw new AppError('validation_failed', 'Dafür reichen die Sterne noch nicht');
      return tx.familyRedemption.create({
        data: { workspaceId, personId, title, cost },
        select: { id: true },
      });
    });
  }

  async undoRedeem(user: AuthUser, id: string): Promise<void> {
    const row = await this.prisma.client.familyRedemption.findUnique({ where: { id } });
    const { workspaceId } = await this.visible(user, row);
    await this.write(user, workspaceId, (tx) => tx.familyRedemption.deleteMany({ where: { id } }));
  }

  /* Eingaben prüfen */

  private async person(tx: Tx, workspaceId: string, body: unknown) {
    const { icon, ...data } = parse(familyPersonSchema, body);
    if (data.userId && !(await this.perms.memberRole(data.userId, workspaceId)))
      throw notFound('Mitglied');
    return { ...data, icon: json(icon) };
  }

  private async event(tx: Tx, workspaceId: string, input: z.output<typeof familyEventSchema>) {
    await this.requirePeople(tx, workspaceId, [
      ...input.personIds,
      ...(input.helperId ? [input.helperId] : []),
    ]);
    const { day, endDay, until, weekdays, ...rest } = input;
    const once = input.repeat === 'none';
    return {
      ...rest,
      day: toDate(day),
      endDay: once && endDay && endDay > day ? toDate(endDay) : null,
      until: !once && until ? toDate(until) : null,
      weekdays: input.repeat === 'weekly' || input.repeat === 'biweekly' ? weekdays : [],
      // Aus einem einmaligen Termin wird sonst später eine Wiederholung mit alten Lücken
      ...(once && { skipped: [] }),
    };
  }

  private async chore(tx: Tx, workspaceId: string, body: unknown) {
    const { startDay, icon, ...data } = parse(familyChoreSchema, body);
    await this.requirePeople(tx, workspaceId, data.personIds);
    return { ...data, icon: json(icon), startDay: toDate(startDay) };
  }

  private async note(tx: Tx, workspaceId: string, body: unknown) {
    const data = parse(familyNoteSchema, body);
    await this.requirePeople(tx, workspaceId, data.personId ? [data.personId] : []);
    return data;
  }

  private async requirePeople(tx: Tx, workspaceId: string, ids: string[]): Promise<void> {
    const wanted = [...new Set(ids)];
    if (!wanted.length) return;
    const known = await tx.familyPerson.count({ where: { workspaceId, id: { in: wanted } } });
    if (known !== wanted.length) throw notFound('Person');
  }

  private async requireSpace(tx: Tx, workspaceId: string, part: FamilyPart): Promise<void> {
    const where = { workspaceId };
    const count = await {
      people: () => tx.familyPerson.count({ where }),
      events: () => tx.familyEvent.count({ where }),
      chores: () => tx.familyChore.count({ where: { ...where, archivedAt: null } }),
      rewards: () => tx.familyReward.count({ where }),
      notes: () => tx.familyNote.count({ where }),
    }[part]();
    if (count >= LIMITS[part])
      throw new AppError('validation_failed', `Höchstens ${LIMITS[part]} Einträge`);
  }

  private async own(user: AuthUser, part: FamilyPart, id: string) {
    const db = this.prisma.client;
    const query = { where: { id }, select: { workspaceId: true } };
    const row = await {
      people: () => db.familyPerson.findUnique(query),
      events: () => db.familyEvent.findUnique(query),
      chores: () => db.familyChore.findFirst({ ...query, where: { id, archivedAt: null } }),
      rewards: () => db.familyReward.findUnique(query),
      notes: () => db.familyNote.findUnique(query),
    }[part]();
    return this.visible(user, row);
  }

  private async visible<T extends { workspaceId: string }>(
    user: AuthUser,
    row: T | null,
  ): Promise<T> {
    if (!row || !(await this.perms.memberRole(user.id, row.workspaceId))) throw notFound('Eintrag');
    return row;
  }

  /** Ändern und die anderen Browser im Workspace benachrichtigen */
  private async write<T>(
    user: AuthUser,
    workspaceId: string,
    change: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const result = await change(tx);
        await recordEvent(tx, {
          workspaceId,
          type: 'family.changed',
          entityId: workspaceId,
          actorId: user.id,
          payload: {},
        });
        return result;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === 'P2002')
          throw new AppError('conflict', 'Dieses Konto gehört schon zu einer anderen Person');
        // Jemand anderes hat den Eintrag gerade gelöscht
        if (e.code === 'P2025') throw notFound('Eintrag');
      }
      throw e;
    }
  }
}

function partOf(name: string): FamilyPart {
  const part = FAMILY_PARTS.find((p) => p === name);
  if (!part) throw notFound();
  return part;
}

function reward(body: unknown) {
  const { icon, ...data } = parse(familyRewardSchema, body);
  return { ...data, icon: json(icon) };
}

const eventDto = (e: FamilyEvent): FamilyEventDto => ({
  id: e.id,
  title: e.title,
  personIds: e.personIds,
  helperId: e.helperId,
  day: toDay(e.day),
  endDay: e.endDay && toDay(e.endDay),
  startTime: e.startTime,
  endTime: e.endTime,
  place: e.place,
  note: e.note,
  repeat: e.repeat as FamilyRepeat,
  weekdays: e.weekdays,
  until: e.until && toDay(e.until),
  skipped: e.skipped.map(toDay),
});
const choreDto = (c: FamilyChore): FamilyChoreDto => ({
  id: c.id,
  title: c.title,
  icon: c.icon as PageIcon | null,
  personIds: c.personIds,
  turn: c.turn as FamilyTurn,
  weekdays: c.weekdays,
  startDay: toDay(c.startDay),
  stars: c.stars,
});
const rewardDto = (r: FamilyReward): FamilyRewardDto => ({
  id: r.id,
  title: r.title,
  icon: r.icon as PageIcon | null,
  cost: r.cost,
});
const noteDto = (n: FamilyNote): FamilyNoteDto => ({
  id: n.id,
  text: n.text,
  color: n.color as ContactColor,
  personId: n.personId,
});
