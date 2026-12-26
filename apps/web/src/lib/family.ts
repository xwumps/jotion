import {
  CONTACT_COLORS,
  dutiesOn,
  type ContactColor,
  type FamilyCheckDto,
  type FamilyDto,
  type FamilyDuty,
  type FamilyPersonDto,
} from '@jotion/shared';
import { toolHref } from './tools';

export const familyHref = (ws: string, day?: string) =>
  `${toolHref(ws, 'family')}${day ? `?day=${day}` : ''}`;

/** Farbe für die nächste Person: die erste, die noch niemand hat */
export function freeColor(people: Pick<FamilyPersonDto, 'color'>[]): ContactColor {
  const order: ContactColor[] = ['blue', 'pink', 'green', 'orange', 'purple', 'red', 'yellow'];
  return (
    order.find((c) => !people.some((p) => p.color === c)) ??
    CONTACT_COLORS[people.length % CONTACT_COLORS.length]!
  );
}

/** Häkchen und Sterne schon zeigen, bevor der Server antwortet */
export function applyCheck(
  data: FamilyDto,
  duty: Pick<FamilyDuty, 'chore' | 'day'>,
  personId: string,
  done: boolean,
): FamilyDto {
  const { chore, day } = duty;
  const each = chore.turn === 'each' && chore.personIds.length > 1;
  const same = (c: FamilyCheckDto) =>
    c.choreId === chore.id && c.day === day && (!each || c.personId === personId);
  const old = data.checks.filter(same);
  const stars = new Map<string, number>();
  for (const c of old) stars.set(c.personId, (stars.get(c.personId) ?? 0) - chore.stars);
  if (done) stars.set(personId, (stars.get(personId) ?? 0) + chore.stars);
  return {
    ...data,
    checks: [
      ...data.checks.filter((c) => !same(c)),
      ...(done ? [{ choreId: chore.id, personId, day }] : []),
    ],
    people: data.people.map((p) => ({ ...p, stars: p.stars + (stars.get(p.id) ?? 0) })),
  };
}

/** Hat die Person an diesem Tag alles geschafft (und überhaupt etwas zu tun gehabt)? */
export function allDone(data: FamilyDto, personId: string, day: string, today: string): boolean {
  const mine = dutiesOn(data.chores, data.checks, day, today).filter(
    (d) => d.personId === personId,
  );
  return mine.length > 0 && mine.every((d) => d.doneBy);
}
