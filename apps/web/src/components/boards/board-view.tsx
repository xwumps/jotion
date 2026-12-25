'use client';

import { boardMap } from '@jotion/editor/board';
import type { PageDto } from '@jotion/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { userColor } from '@/lib/presence-store';
import { useMe } from '../app/providers';
import { openPageSession, type PageSession } from '../editor/collab-client';
import { usePresenceSync, waitForInitialContent } from '../editor/page-editor';
import { useTrackSaveState } from '../editor/save-status';
import { BoardCanvas } from './board-canvas';
import { BoardStore, parseElements } from './board-store';
import { BoardPicture } from './element-view';

/** Whiteboard einer Seite: verbindet das Yjs-Dokument der Seite mit der Zeichenfläche. */
export function BoardView({ page, editable }: { page: PageDto; editable: boolean }) {
  const [session, setSession] = useState<PageSession | null>(null);
  useEffect(() => {
    let cancelled = false;
    const s = openPageSession(page.id);
    void waitForInitialContent(s, () => boardMap(s.doc).size > 0).then(() => {
      if (!cancelled) setSession(s);
    });
    return () => {
      cancelled = true;
      setSession(null);
      s.destroy();
    };
  }, [page.id]);
  if (!session) return <div className="jt-board flex-1" aria-busy="true" />;
  return <Connected page={page} editable={editable} session={session} />;
}

function Connected({
  page,
  editable,
  session,
}: {
  page: PageDto;
  editable: boolean;
  session: PageSession;
}) {
  const me = useMe();
  const { provider } = session;
  const [readOnly, setReadOnly] = useState(false);
  const [store, setStore] = useState<BoardStore | null>(null);
  useTrackSaveState(provider, editable);
  usePresenceSync(page.id, session);

  useEffect(() => {
    const s = new BoardStore(session.doc);
    setStore(s);
    return () => s.destroy();
  }, [session]);
  useEffect(() => {
    provider.awareness?.setLocalStateField('user', {
      userId: me.user.id,
      name: me.user.name,
      color: userColor(me.user.id),
    });
    const onAuth = ({ scope }: { scope: 'read-write' | 'readonly' }) =>
      setReadOnly(scope === 'readonly');
    provider.on('authenticated', onAuth);
    return () => void provider.off('authenticated', onAuth);
  }, [provider, me.user.id, me.user.name]);

  if (!store) return <div className="jt-board flex-1" aria-busy="true" />;
  return (
    <BoardCanvas page={page} store={store} provider={provider} editable={editable && !readOnly} />
  );
}

/** Gespeicherte Elemente (Versionen, Druck, Übersicht) geprüft als Bild */
export function BoardSnapshot({
  elements,
  className,
  tiny,
}: {
  elements: unknown[];
  className?: string;
  tiny?: boolean;
}) {
  const t = useTranslations('boards');
  const list = parseElements(elements);
  if (!list.length)
    return <p className="p-4 text-center text-[13px] text-fg-subtle">{t('emptyBoard')}</p>;
  return <BoardPicture elements={list} className={className} tiny={tiny} />;
}
