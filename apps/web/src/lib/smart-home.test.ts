import type { SmartEntityDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import { applySmartAction, moveEntity, moveRoom, smartRooms } from './smart-home';

const entity = (id: string, area: string | null, patch: Partial<SmartEntityDto> = {}) =>
  ({ id, domain: id.split('.')[0], area, state: 'off', level: null, ...patch }) as SmartEntityDto;
const list = [
  entity('light.a', 'Büro'),
  entity('light.b', 'Flur'),
  entity('light.c', 'Büro'),
  entity('light.d', null),
];
const ids = (l: SmartEntityDto[]) => l.map((e) => e.id.slice(6)).join('');

describe('Zuhause', () => {
  it('gruppiert nach Raum in der eigenen Reihenfolge', () => {
    expect(smartRooms(list).map((r) => [r.area, ids(r.entities)])).toEqual([
      ['Büro', 'ac'],
      ['Flur', 'b'],
      [null, 'd'],
    ]);
  });

  it('verschiebt Geräte im Raum und ganze Räume', () => {
    expect(ids(moveEntity(list, 'light.c', -1))).toBe('cabd');
    expect(ids(moveEntity(list, 'light.a', -1))).toBe('acbd');
    expect(ids(moveRoom(list, 'Flur', -1))).toBe('bacd');
    expect(ids(moveRoom(list, null, 1))).toBe('acbd');
  });

  it('zeigt das Ergebnis einer Aktion sofort', () => {
    const light = entity('light.a', null);
    expect(applySmartAction(light, { action: 'brightness', value: 40 })).toMatchObject({
      state: 'on',
      level: 40,
    });
    expect(applySmartAction(light, { action: 'brightness', value: 0 }).state).toBe('off');
    const cover = entity('cover.a', null, { state: 'open', level: 60 });
    expect(applySmartAction(cover, { action: 'close' })).toMatchObject({
      state: 'closing',
      level: 0,
    });
    const scene = entity('scene.a', null, { state: 'unknown' });
    expect(applySmartAction(scene, { action: 'on' })).toBe(scene);
  });
});
