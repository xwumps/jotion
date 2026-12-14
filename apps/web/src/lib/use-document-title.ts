'use client';

import { useEffect } from 'react';

/**
 * Setzt den Tab-Titel und hält ihn, solange die Komponente sichtbar ist. Next.js schreibt nach
 * einem Seitenwechsel den Standardtitel aus den Metadaten in den Kopf, teils erst nachdem die
 * Seite ihren eigenen Titel gesetzt hat. Ohne Beobachter stünde im Tab dann nur „Jotion“.
 */
export function useDocumentTitle(title: string | null) {
  useEffect(() => {
    if (title === null) return;
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [title]);
}
