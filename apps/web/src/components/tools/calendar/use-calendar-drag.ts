'use client';

import type { DateValue } from '@jotion/shared';
import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { moveToTime, rangeOf, resizeToDay, resizeToTime, snap } from '@/lib/calendar';
import { moveToDay, withoutTime } from '@/lib/planner';
import { minuteOf } from '@/lib/timetable';
import { dayNum } from '../../database/views/dates';
import type { Entry } from './entries';

/** Stelle im Raster: Spalte mit Uhrzeit (`data-cal-time`) oder Tagesfeld (`data-cal-day`) */
interface Point {
  day: string;
  minute: number | null;
}
export type DragMode = 'move' | 'resize' | 'create';
export interface DragState {
  mode: DragMode;
  entry: Entry | null;
  date: DateValue;
}

const LONG_PRESS = 300;
const EDGE = 48;

function pointAt(x: number, y: number): Point | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const slot = el.closest<HTMLElement>('[data-cal-time],[data-cal-day]');
    if (!slot) continue;
    const { calTime, calDay } = slot.dataset;
    if (calDay) return { day: calDay, minute: null };
    const box = slot.getBoundingClientRect();
    return { day: calTime!, minute: ((y - box.top) / box.height) * 1440 };
  }
  return null;
}

/** Neues Datum für die Stelle unter dem Zeiger */
function dateAt(mode: DragMode, entry: Entry | null, from: Point, to: Point): DateValue | null {
  if (!entry) {
    const slot = (p: Point): Point => ({ ...p, minute: p.minute === null ? null : snap(p.minute) });
    return rangeOf(slot(from), slot(to));
  }
  const { date } = entry;
  if (mode === 'resize')
    return to.minute === null
      ? resizeToDay(date, to.day)
      : resizeToTime(date, to.day, snap(to.minute));
  if (to.minute !== null && entry.kind === 'row') {
    // Gegriffene Stelle bleibt unter dem Zeiger; aus der ganztägigen Zeile zählt der Zeiger selbst
    if (from.minute === null) return moveToTime(date, to.day, snap(to.minute - 15));
    const grabbed =
      (dayNum(from.day) - dayNum(entry.day)) * 1440 + from.minute - minuteOf(date.start);
    return moveToTime(date, to.day, snap(to.minute - grabbed));
  }
  // Aus der Zeitleiste in die ganztägige Zeile: die Uhrzeit fällt weg
  if (from.minute !== null) return date.hasTime ? withoutTime(date, to.day) : date;
  return moveToDay(date, from.day, to.day);
}

/**
 * Ziehen im Kalender mit Maus, Stift und Finger: verschieben, Dauer ändern, neuen Eintrag
 * aufziehen. Mit dem Finger beginnt es nach kurzem Halten, damit Scrollen und Wischen bleiben.
 * Ein Klick ins Freie meldet sich über `onTap`.
 */
export function useCalendarDrag({
  scroller,
  onDrop,
  onCreate,
  onTap,
}: {
  scroller: RefObject<HTMLElement | null>;
  onDrop: (entry: Entry, date: DateValue) => void;
  onCreate: (date: DateValue) => void;
  onTap: (point: { day: string; minute: number | null }) => void;
}) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ onDrop, onCreate, onTap });
  latest.current = { onDrop, onCreate, onTap };
  useEffect(() => () => stop.current?.(), []);

  const begin = useCallback(
    (e: PointerEvent<HTMLElement>, mode: DragMode, entry: Entry | null) => {
      if (e.button !== 0 || !e.isPrimary) return;
      const from = pointAt(e.clientX, e.clientY);
      if (!from) return;
      e.stopPropagation();
      stop.current?.();
      const target = e.target as HTMLElement;
      const touch = e.pointerType === 'touch';
      const origin = { x: e.clientX, y: e.clientY };
      const at = { ...origin };
      let active = false;
      let date: DateValue | null = null;
      let frame = 0;

      const update = () => {
        const to = pointAt(at.x, at.y);
        const next = to && dateAt(mode, entry, from, to);
        if (!next || JSON.stringify(next) === JSON.stringify(date)) return;
        date = next;
        setDrag({ mode, entry, date });
      };
      // Am oberen und unteren Rand rollt die Ansicht mit
      const roll = () => {
        const el = scroller.current;
        if (el) {
          const box = el.getBoundingClientRect();
          const by =
            at.y < box.top + EDGE + 40 && from.minute !== null
              ? -8
              : at.y > box.bottom - EDGE
                ? 8
                : 0;
          const before = el.scrollTop;
          if (by) el.scrollTop += by;
          if (el.scrollTop !== before) update();
        }
        frame = requestAnimationFrame(roll);
      };
      const start = () => {
        active = true;
        document.body.style.cursor = mode === 'resize' ? 'ns-resize' : 'grabbing';
        document.body.style.userSelect = 'none';
        if (touch) navigator.vibrate?.(10);
        update();
        frame = requestAnimationFrame(roll);
      };
      const timer = touch ? setTimeout(start, LONG_PRESS) : undefined;

      const onMove = (ev: globalThis.PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        at.x = ev.clientX;
        at.y = ev.clientY;
        const far = Math.hypot(at.x - origin.x, at.y - origin.y) > (touch ? 10 : 5);
        if (active) update();
        else if (far) {
          if (touch) finish();
          else start();
        }
      };
      const onUp = (ev: globalThis.PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        const [was, result] = [active, date];
        finish();
        if (!was) {
          if (!entry) latest.current.onTap(from);
          return;
        }
        // Der Klick nach dem Loslassen öffnet nichts
        const swallow = (c: MouseEvent) => {
          c.stopPropagation();
          c.preventDefault();
        };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);
        if (!result) return;
        if (!entry) latest.current.onCreate(result);
        else if (JSON.stringify(result) !== JSON.stringify(entry.date))
          latest.current.onDrop(entry, result);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape') return;
        ev.stopPropagation();
        finish();
      };
      const hold = (ev: TouchEvent) => active && ev.preventDefault();
      const noMenu = (ev: Event) => touch && ev.preventDefault();
      const finish = () => {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', finish);
        window.removeEventListener('keydown', onKey, true);
        target.removeEventListener('touchmove', hold);
        window.removeEventListener('contextmenu', noMenu);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        active = false;
        stop.current = null;
        setDrag(null);
      };
      stop.current = finish;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', finish);
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('contextmenu', noMenu);
      // Am berührten Element selbst: das bekommt die Ereignisse auch, wenn es inzwischen weg ist
      target.addEventListener('touchmove', hold, { passive: false });
    },
    [scroller],
  );
  return { drag, begin };
}
export type BeginDrag = ReturnType<typeof useCalendarDrag>['begin'];
