'use client';

import type { TrainingActiveDto, TrainingDto, TrainingEntry } from '@jotion/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError, apiPatch } from '@/lib/api-client';
import { nextOpen, type SetPlace } from '@/lib/training';
import { overviewKey } from './use-training';

export interface SessionTimer {
  /** Pause nach einem Satz oder ein Satz auf Zeit */
  kind: 'rest' | 'work';
  endsAt: number;
  /** Ganze Länge in Sekunden */
  total: number;
  /** Bei `work`: dieser Satz ist danach erledigt */
  place?: SetPlace;
}
interface Draft {
  entries: TrainingEntry[];
  at: SetPlace;
  timer: SessionTimer | null;
  /** Noch nicht auf dem Server */
  dirty: boolean;
}

const storageKey = (id: string) => `jotion:training:${id}`;
const SAVE_MS = 700;
const RETRY_MS = 5000;

function restore(active: TrainingActiveDto): Draft {
  let saved: Partial<Draft> = {};
  try {
    saved = JSON.parse(window.localStorage.getItem(storageKey(active.id)) ?? '{}');
  } catch {
    /* unlesbarer Stand: es gilt der vom Server */
  }
  // Was hier noch nicht gesendet ist, ist neuer als der Stand vom Server
  const entries = saved.dirty && saved.entries ? saved.entries : active.entries;
  const at = saved.at;
  const known = at && entries[at.entry]?.sets[at.set];
  return {
    entries,
    at: known ? at : (nextOpen(entries, 0) ?? { entry: 0, set: 0 }),
    timer: saved.timer ?? null,
    dirty: !!saved.dirty,
  };
}

/**
 * Laufendes Training: Jede Änderung liegt sofort im Browser und kurz darauf auf dem Server. So
 * übersteht es Neuladen, Gerätewechsel und Funklöcher im Studio.
 */
export function useSession(ws: string, active: TrainingActiveDto, onGone: () => void) {
  const qc = useQueryClient();
  const { id } = active;
  const [draft, setDraft] = useState(() => restore(active));
  const [offline, setOffline] = useState(false);
  const latest = useRef(draft);
  const pending = useRef<Promise<void> | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closed = useRef(false);
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  }, [onGone]);

  const patch = useCallback(
    (p: Partial<Draft>) => {
      if (closed.current) return;
      latest.current = { ...latest.current, ...p, ...(p.entries && { dirty: true }) };
      setDraft(latest.current);
      try {
        window.localStorage.setItem(storageKey(id), JSON.stringify(latest.current));
      } catch {
        /* ohne Speicher bleibt der Stand auf dem Server */
      }
    },
    [id],
  );

  const save = useCallback(async () => {
    clearTimeout(timeout.current);
    await pending.current;
    if (closed.current || !latest.current.dirty) return;
    const { entries } = latest.current;
    qc.setQueryData<TrainingDto>(
      overviewKey(ws),
      (d) => d && (d.active?.id === id ? { ...d, active: { ...d.active, entries } } : d),
    );
    const run = async () => {
      try {
        await apiPatch(`/training/workouts/${id}`, { entries });
        setOffline(false);
        if (latest.current.entries === entries) patch({ dirty: false });
      } catch (e) {
        if (e instanceof ApiClientError && e.status === 404) return gone.current();
        setOffline(true);
        clearTimeout(timeout.current);
        timeout.current = setTimeout(() => void save(), RETRY_MS);
      }
    };
    pending.current = run();
    await pending.current;
  }, [id, patch, qc, ws]);

  useEffect(() => {
    if (!draft.dirty) return;
    timeout.current = setTimeout(() => void save(), SAVE_MS);
    return () => clearTimeout(timeout.current);
  }, [draft.entries, draft.dirty, save]);
  // Beim Verlassen nicht erst auf die Wartezeit warten
  useEffect(() => () => void save(), [save]);

  /** Vor Abschluss oder Verwerfen: nichts mehr senden, laufendes Speichern abwarten */
  const close = useCallback(async () => {
    closed.current = true;
    clearTimeout(timeout.current);
    await pending.current;
  }, []);
  const reopen = useCallback(() => {
    closed.current = false;
  }, []);
  const forget = useCallback(() => {
    try {
      window.localStorage.removeItem(storageKey(id));
    } catch {
      /* nichts zu tun */
    }
  }, [id]);
  return { draft, patch, offline, close, reopen, forget };
}

/** Bildschirm anlassen, solange trainiert wird (wo der Browser das kann) */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const request = async () => {
      if (document.hidden || !('wakeLock' in navigator)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (over) void next.release();
        else lock = next;
      } catch {
        /* z. B. Energiesparmodus */
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}
