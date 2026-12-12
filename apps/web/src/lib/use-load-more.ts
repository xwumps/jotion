'use client';

import { useEffect, useState } from 'react';

interface Pager {
  hasNextPage: boolean;
  isFetching: boolean;
  fetchNextPage: () => Promise<unknown>;
}

/**
 * Lädt die nächste Seite, solange das zurückgegebene Element (am Ende einer Liste) sichtbar
 * ist. Die Sichtbarkeit wird als Zustand gehalten: Fällt sie in ein laufendes Neuladen
 * (z. B. nach dem Verschieben einer Karte), wird danach nachgeladen statt gar nicht.
 * Das Element kommt über eine Callback-Ref: Wird es neu eingehängt (Spalte neu gerendert),
 * beobachtet der Observer das neue Element statt weiter das abgehängte alte.
 */
export function useLoadMore({ hasNextPage, isFetching, fetchNextPage }: Pager) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!el || !hasNextPage) return setVisible(false);
    const io = new IntersectionObserver((e) => setVisible(e.some((x) => x.isIntersecting)), {
      rootMargin: '200px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [el, hasNextPage]);
  useEffect(() => {
    if (visible && hasNextPage && !isFetching) void fetchNextPage();
  }, [visible, hasNextPage, isFetching, fetchNextPage]);
  return setEl;
}
