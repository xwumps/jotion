'use client';

/**
 * 1.3.11: Zustand der Bildschirmtastatur auf Handy und Tablet, gemessen am sichtbaren Bereich
 * (visualViewport). `seen` merkt sich, ob das Gerät überhaupt eine Bildschirmtastatur zeigt
 * (iPad mit angesteckter Tastatur tut das nicht).
 */
export const softKeyboard = { open: false, seen: false, height: 0 };

let installed = false;

/**
 * Höhe der Tastatur in px (0, wenn zu); beim Zoomen bleibt der letzte Wert stehen.
 *
 * 1.3.13: Nur die Höhe des sichtbaren Bereichs zählt, nicht seine Lage. Scrollt iOS beim Schreiben
 * (Zeile über die Tastatur), verschiebt es den sichtbaren Bereich im Layout nach unten
 * (offsetTop wächst). Mit offsetTop gerechnet sah das wie eine geschlossene Tastatur aus, der
 * Editor gab den Fokus ab und die Tastatur ging nach jedem Buchstaben zu.
 */
export function measureSoftKeyboard(): number {
  const vv = typeof window === 'undefined' ? null : window.visualViewport;
  if (!vv) return 0;
  if (vv.scale > 1.01) return softKeyboard.height;
  return Math.max(0, window.innerHeight - vv.height);
}

/** Abstand vom unteren Rand des Layouts bis zum unteren Rand des sichtbaren Bereichs (für fixe Leisten) */
export function visibleBottomInset(): number {
  const vv = typeof window === 'undefined' ? null : window.visualViewport;
  if (!vv) return 0;
  return Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
}

export function watchSoftKeyboard(): void {
  if (installed || typeof window === 'undefined' || !window.visualViewport) return;
  installed = true;
  const vv = window.visualViewport;
  const update = () => {
    const h = measureSoftKeyboard();
    softKeyboard.height = h;
    if (h > 120) {
      softKeyboard.open = true;
      softKeyboard.seen = true;
    } else if (h < 40) softKeyboard.open = false;
  };
  update();
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
}
