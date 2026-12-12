'use client';

import { useCallback, type MouseEvent } from 'react';

// Letzte bekannte Zeigerposition im Fenster. React verarbeitet ein Ereignis an der Wurzel, bevor
// es das Fenster erreicht, im Handler steht hier also noch die Position vor diesem Ereignis.
let pointer: { x: number; y: number } | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener(
    'mousemove',
    (e) => {
      pointer = { x: e.clientX, y: e.clientY };
    },
    { passive: true, capture: false },
  );
}

/**
 * Hover-Auswahl für Tastatur-Menüs (Slash, Erwähnung, Emoji). Öffnet sich ein Menü unter dem
 * ruhenden Mauszeiger, meldet der Browser trotzdem eine Mausbewegung. Dann sprang die Auswahl
 * auf den Eintrag unter dem Zeiger und Enter fügte etwas anderes ein als oben angezeigt.
 * Gewählt wird deshalb nur, wenn sich der Zeiger wirklich bewegt hat.
 */
export function useHoverSelect(select: (index: number) => void) {
  return useCallback(
    (index: number) => (e: MouseEvent) => {
      if (pointer && pointer.x === e.clientX && pointer.y === e.clientY) return;
      select(index);
    },
    [select],
  );
}
