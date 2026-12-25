import type { HocuspocusProvider } from '@hocuspocus/provider';
import type { BoardElement } from '@jotion/editor/board';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Point } from './geometry';

/** Was andere gerade tun (flüchtig über Awareness, nie im Dokument) */
export interface BoardPresence {
  cursor?: Point | null;
  selection?: string[];
  /** Laufendes Verschieben: das Dokument ändert sich erst beim Loslassen */
  drag?: (Point & { ids: string[] }) | null;
  /** Strich, der gerade gezeichnet wird */
  stroke?: (Pick<BoardElement, 'color' | 'size' | 'marker'> & { pts: number[] }) | null;
}
export interface RemoteUser extends BoardPresence {
  clientId: number;
  name: string;
  color: string;
}

const NOBODY: RemoteUser[] = [];
const SEND_MS = 50;
const point = (v: unknown): Point | null => {
  const p = v as Point | null | undefined;
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null;
};

export function useRemoteUsers(provider: HocuspocusProvider): RemoteUser[] {
  const [users, setUsers] = useState(NOBODY);
  useEffect(() => {
    const awareness = provider.awareness;
    if (!awareness) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const out: RemoteUser[] = [];
      for (const [clientId, state] of awareness.getStates()) {
        const s = state as { user?: { name?: string; color?: string }; board?: BoardPresence };
        if (clientId === awareness.clientID || !s.user?.name || !s.board) continue;
        const { cursor, selection, drag, stroke } = s.board;
        out.push({
          clientId,
          name: String(s.user.name),
          color: /^#[0-9a-f]{6}$/i.test(s.user.color ?? '') ? s.user.color! : '#999999',
          cursor: point(cursor),
          selection: Array.isArray(selection) ? selection.slice(0, 200).map(String) : [],
          drag: point(drag) && Array.isArray(drag?.ids) ? drag : null,
          stroke: Array.isArray(stroke?.pts) && stroke.pts.every(Number.isFinite) ? stroke : null,
        });
      }
      setUsers((old) => (out.length || old.length ? out : old));
    };
    const onChange = () => {
      frame ||= requestAnimationFrame(read);
    };
    read();
    awareness.on('change', onChange);
    return () => {
      awareness.off('change', onChange);
      cancelAnimationFrame(frame);
    };
  }, [provider]);
  return users;
}

/** Eigenen Zustand gebremst verschicken; der letzte Stand kommt immer an */
export function useSendPresence(provider: HocuspocusProvider) {
  const state = useRef<BoardPresence>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return useMemo(
    () => (patch: BoardPresence) => {
      state.current = { ...state.current, ...patch };
      timer.current ??= setTimeout(() => {
        timer.current = null;
        provider.awareness?.setLocalStateField('board', state.current);
      }, SEND_MS);
    },
    [provider],
  );
}
