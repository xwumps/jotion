import type { Widget, WidgetType } from '@jotion/shared';

/** Anfangsgröße je Kartenart im 12-Spalten-Raster */
export const SIZE: Record<WidgetType, { w: number; h: number }> = {
  upcoming: { w: 6, h: 6 },
  overdue: { w: 6, h: 6 },
  board: { w: 12, h: 9 },
  chart: { w: 6, h: 8 },
  calendar: { w: 12, h: 10 },
  kpi: { w: 3, h: 4 },
  recent: { w: 6, h: 6 },
  favorites: { w: 6, h: 6 },
  note: { w: 4, h: 5 },
  links: { w: 4, h: 5 },
  timetable: { w: 12, h: 14 },
  school_day: { w: 6, h: 8 },
  homework: { w: 6, h: 5 },
  exams: { w: 6, h: 5 },
  smarthome: { w: 6, h: 7 },
};

export function newWidget(type: WidgetType, y: number): Widget {
  return {
    id: `${type}-${crypto.randomUUID().slice(0, 8)}`,
    type,
    title: '',
    x: 0,
    y,
    ...SIZE[type],
    databaseId: null,
    viewId: null,
    schoolAreaId: null,
    days: 14,
    text: '',
    links: [],
  };
}
