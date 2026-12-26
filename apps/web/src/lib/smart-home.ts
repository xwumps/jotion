import type { SmartActionInput, SmartEntityDto } from '@jotion/shared';

/** Zustand nach einer Aktion, wie ihn Home Assistant gleich melden wird (rein, für Tests) */
export function applySmartAction(e: SmartEntityDto, input: SmartActionInput): SmartEntityDto {
  switch (input.action) {
    case 'on':
      return e.domain === 'scene' || e.domain === 'script' ? e : { ...e, state: 'on' };
    case 'off':
      return { ...e, state: 'off' };
    case 'brightness':
      return { ...e, state: input.value ? 'on' : 'off', level: input.value || null };
    case 'open':
    case 'close': {
      const open = input.action === 'open';
      return {
        ...e,
        state: open ? 'opening' : 'closing',
        level: e.level === null ? null : open ? 100 : 0,
      };
    }
    case 'position':
      return { ...e, state: input.value ? 'open' : 'closed', level: input.value };
    case 'volume':
      return { ...e, level: input.value };
    case 'temperature':
      return { ...e, target: input.value };
    case 'play':
      return { ...e, state: 'playing' };
    case 'pause':
      return { ...e, state: 'paused' };
    default:
      return e;
  }
}

export interface Room {
  area: string | null;
  entities: SmartEntityDto[];
}

/** Geräte nach Raum; Räume in der Reihenfolge ihres ersten Geräts */
export function smartRooms(entities: SmartEntityDto[]): Room[] {
  const rooms = new Map<string | null, SmartEntityDto[]>();
  for (const e of entities) rooms.set(e.area, [...(rooms.get(e.area) ?? []), e]);
  return [...rooms].map(([area, list]) => ({ area, entities: list }));
}

/** Gerät innerhalb seines Raums verschieben */
export function moveEntity(entities: SmartEntityDto[], id: string, by: 1 | -1): SmartEntityDto[] {
  return smartRooms(entities).flatMap((r) => swap(r.entities, (e) => e.id === id, by));
}

/** Ganzen Raum verschieben */
export function moveRoom(
  entities: SmartEntityDto[],
  area: string | null,
  by: 1 | -1,
): SmartEntityDto[] {
  return swap(smartRooms(entities), (r) => r.area === area, by).flatMap((r) => r.entities);
}

function swap<T>(list: T[], match: (x: T) => boolean, by: 1 | -1): T[] {
  const at = list.findIndex(match);
  const to = at + by;
  if (at < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[at], next[to]] = [next[to]!, next[at]!];
  return next;
}

/** Eingeschaltete Lichter */
export const lightsOn = (entities: SmartEntityDto[]) =>
  entities.filter((e) => e.domain === 'light' && e.state === 'on');

const OPENINGS = ['window', 'door', 'garage_door', 'opening'];
/** Offene Fenster und Türen */
export const openings = (entities: SmartEntityDto[]) =>
  entities.filter(
    (e) =>
      e.domain === 'binary_sensor' && e.state === 'on' && OPENINGS.includes(e.deviceClass ?? ''),
  );
