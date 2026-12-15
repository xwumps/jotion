import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { softKeyboard, watchSoftKeyboard } from '@/lib/soft-keyboard';
import { TEXT_ENTRY } from '@/lib/touch';

/** So lange bleibt der Editor nach dem Loslassen gesperrt, bis iOS den Tipp verarbeitet hat */
const RELEASE_MS = 400;

/**
 * 1.3.9: Antippen von nicht bearbeitbaren Inseln im Editor (Inline-Datenbanken, Knöpfe,
 * Seitenlinks, To-do-Haken) soll weder die Tastatur öffnen noch den Block blau markieren.
 * iOS setzt beim Antippen sonst die Schreibmarke in den umgebenden Editor, egal was die Insel
 * mit dem Ereignis macht. Deshalb ist der Editor für die Dauer der Berührung nicht bearbeitbar
 * (contenteditable=false); danach wird er wieder freigegeben. Textfelder in der Insel (z. B.
 * Zellen beim Bearbeiten) bleiben ausgenommen, Maus und Stift sind nicht betroffen.
 *
 * To-do-Kästchen sind ausgenommen: Auf dem iPhone kam der Tipp bei gesperrtem Editor nicht mehr
 * beim Kästchen an. Ein Antippen setzt den Haken stattdessen direkt (der Klick wird abgefangen),
 * so fokussiert der Editor nicht und es öffnet sich keine Tastatur.
 */
export const TouchIslandGuard = Extension.create({
  name: 'touchIslandGuard',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('touchIslandGuard'),
        view(view) {
          let locked = false;
          let timer: ReturnType<typeof setTimeout> | null = null;
          const unlock = () => {
            timer = null;
            if (!locked) return;
            locked = false;
            if (view.editable) view.dom.setAttribute('contenteditable', 'true');
          };
          /** Letzte Berührung im Editor war ein Finger (dann hakt der folgende Klick selbst ab) */
          let touch = false;
          const onPointerDown = (e: PointerEvent) => {
            touch = e.pointerType === 'touch';
            const box = (e.target as HTMLElement | null)?.closest?.('li[data-checked] > label');
            // Ohne das folgende mousedown bekommt der Editor keinen Fokus (keine Tastatur)
            if (touch && box && view.editable) e.preventDefault();
            // Toggle-Pfeil ohne Fokus im Editor: ebenso keine Tastatur (siehe onClick)
            const arrow = (e.target as HTMLElement | null)?.closest?.(TOGGLE_ARROW);
            if (touch && arrow && view.editable && !view.hasFocus()) e.preventDefault();
          };
          /**
           * 1.3.12: Auf dem iPhone kamen trotz allem noch die nachgereichten Mausereignisse an,
           * der Editor bekam den Fokus und die Tastatur ging mit der alten Schreibmarke auf.
           * Kästchen und Toggle-Pfeil reagieren deshalb schon auf die Berührung selbst: Ist sie
           * abgebrochen (preventDefault auf touchstart), schickt der Browser weder Maus- noch
           * Klickereignisse, und nichts fokussiert den Editor. Umgeschaltet wird beim Loslassen.
           */
          let control: { el: HTMLElement; x: number; y: number } | null = null;
          /** Zeitpunkt, zu dem eine Berührung zuletzt selbst umgeschaltet hat (Klick dann ignorieren) */
          let handledAt = 0;
          const tapControl = (target: EventTarget | null): HTMLElement | null => {
            const el = target as HTMLElement | null;
            const box = el?.closest?.<HTMLElement>('li[data-checked] > label');
            if (box && view.dom.contains(box)) return box;
            const arrow = el?.closest?.<HTMLElement>(TOGGLE_ARROW);
            if (arrow && view.dom.contains(arrow) && !view.hasFocus()) return arrow;
            return null;
          };
          const onControlStart = (e: TouchEvent) => {
            control = null;
            const first = e.touches[0];
            if (!view.editable || e.touches.length !== 1 || !first) return;
            const el = tapControl(e.target);
            if (!el) return;
            e.preventDefault();
            control = { el, x: first.clientX, y: first.clientY };
          };
          const onControlEnd = (e: TouchEvent) => {
            const c = control;
            control = null;
            const end = e.changedTouches[0];
            if (!c || !end || !view.editable) return;
            if (Math.hypot(end.clientX - c.x, end.clientY - c.y) > 10) return;
            e.preventDefault();
            handledAt = Date.now();
            if (c.el.matches(TOGGLE_ARROW)) toggleDetails(view, c.el.parentElement as HTMLElement);
            else toggleTask(view, c.el.parentElement as HTMLElement);
          };
          // Falls doch ein mousedown kommt: kein Fokus aus dem Kästchen oder Pfeil
          const onMouseDown = (e: MouseEvent) => {
            if (touch && view.editable && tapControl(e.target)) e.preventDefault();
          };
          const onClick = (e: MouseEvent) => {
            if (!touch || !view.editable) return;
            if (Date.now() - handledAt < 800 && tapControl(e.target)) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            // 1.3.11: Tiptap fokussiert beim Auf- und Zuklappen den Editor, das öffnete auf Touch
            // die Tastatur. War sie zu, klappt der Toggle jetzt ohne Fokus um.
            const arrow = (e.target as HTMLElement | null)?.closest?.(TOGGLE_ARROW);
            if (arrow && view.dom.contains(arrow) && !view.hasFocus()) {
              e.preventDefault();
              e.stopPropagation();
              toggleDetails(view, arrow.parentElement as HTMLElement);
              return;
            }
            const box = (e.target as HTMLElement | null)?.closest?.('li[data-checked] > label');
            if (!box || !view.dom.contains(box)) return;
            e.preventDefault();
            e.stopPropagation();
            // Erst nach dem Klick: Der abgebrochene Klick setzt das Kästchen sonst wieder zurück
            const li = box.parentElement as HTMLElement;
            setTimeout(() => toggleTask(view, li), 0);
          };
          watchSoftKeyboard();
          /** Beginn der letzten Berührung mit einem Finger (für die Tastatur, siehe onTapEnd) */
          let tap: { x: number; y: number; at: number } | null = null;
          const onStart = (e: TouchEvent) => {
            const first = e.touches[0];
            tap =
              e.touches.length === 1 && first
                ? { x: first.clientX, y: first.clientY, at: Date.now() }
                : null;
            if (!view.editable) return;
            const target = e.target as HTMLElement | null;
            // To-do-Kästchen: kein Sperren (siehe oben)
            if (target?.closest?.('li[data-checked] > label')) return;
            const island = target?.closest?.('[contenteditable="false"]');
            if (!island || island === view.dom || !view.dom.contains(island)) return;
            const entry = target!.closest(TEXT_ENTRY);
            if (entry && island.contains(entry)) return;
            if (timer) clearTimeout(timer);
            timer = null;
            locked = true;
            view.dom.setAttribute('contenteditable', 'false');
            // Hatte der Editor den Fokus (Tastatur offen oder gerade geschlossen), gibt er ihn ab
            if (document.activeElement === view.dom) view.dom.blur();
          };
          const onEnd = () => {
            if (!locked) return;
            if (timer) clearTimeout(timer);
            timer = setTimeout(unlock, RELEASE_MS);
          };
          /**
           * 1.3.11: Hat der Editor den Fokus noch, obwohl die Bildschirmtastatur zu ist (über ihre
           * eigene Taste geschlossen), öffnet iOS sie beim Antippen nicht wieder: Das erste
           * Antippen zeigte nur die Leiste unten, erst das zweite die Tastatur. Der Editor gibt
           * den Fokus deshalb am Ende des Tipps ab; der Tipp selbst fokussiert ihn neu, das
           * öffnet die Tastatur und setzt die Schreibmarke.
           */
          const onTapEnd = (e: TouchEvent) => {
            const start = tap;
            tap = null;
            if (!start || !view.editable || locked) return;
            const end = e.changedTouches[0];
            if (!end || Date.now() - start.at > 500) return;
            if (Math.hypot(end.clientX - start.x, end.clientY - start.y) > 10) return;
            const target = e.target as HTMLElement | null;
            if (!target || !view.dom.contains(target)) return;
            // Nur im Text: nicht auf Inseln, Kästchen, Links oder Knöpfen
            const island = target.closest('[contenteditable="false"]');
            if (island && island !== view.dom && view.dom.contains(island)) return;
            if (target.closest('a, button, input, textarea, select, [role="button"]')) return;
            if (document.activeElement !== view.dom) return;
            if (!softKeyboard.seen || softKeyboard.open) return;
            // Der folgende Tipp (mousedown) fokussiert neu und setzt die Schreibmarke
            view.dom.blur();
          };
          view.dom.addEventListener('touchstart', onControlStart, {
            capture: true,
            passive: false,
          });
          view.dom.addEventListener('touchend', onControlEnd, { capture: true, passive: false });
          view.dom.addEventListener('mousedown', onMouseDown, true);
          view.dom.addEventListener('touchstart', onStart, { capture: true, passive: true });
          view.dom.addEventListener('touchend', onTapEnd, { passive: true });
          view.dom.addEventListener('pointerdown', onPointerDown, true);
          view.dom.addEventListener('click', onClick, true);
          window.addEventListener('touchend', onEnd, true);
          window.addEventListener('touchcancel', onEnd, true);
          return {
            destroy() {
              view.dom.removeEventListener('touchstart', onControlStart, true);
              view.dom.removeEventListener('touchend', onControlEnd, true);
              view.dom.removeEventListener('mousedown', onMouseDown, true);
              view.dom.removeEventListener('touchstart', onStart, true);
              view.dom.removeEventListener('touchend', onTapEnd);
              view.dom.removeEventListener('pointerdown', onPointerDown, true);
              view.dom.removeEventListener('click', onClick, true);
              window.removeEventListener('touchend', onEnd, true);
              window.removeEventListener('touchcancel', onEnd, true);
              if (timer) clearTimeout(timer);
              unlock();
            },
          };
        },
      }),
    ];
  },
});

/** Pfeil eines Toggles (Tiptap-Details) */
const TOGGLE_ARROW = '[data-type="details"] > button';

/** Toggle auf- oder zuklappen, ohne den Editor zu fokussieren */
function toggleDetails(view: EditorView, dom: HTMLElement) {
  let pos: number;
  try {
    pos = view.posAtDOM(dom, 0) - 1;
  } catch {
    return;
  }
  const node = view.state.doc.nodeAt(pos);
  if (node?.type.name !== 'details') return;
  view.dispatch(
    view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, open: !node.attrs.open }),
  );
}

/** Haken des To-dos umschalten, zu dem das Listenelement gehört */
function toggleTask(view: EditorView, li: HTMLElement) {
  const content = li.querySelector(':scope > div') ?? li;
  let $pos;
  try {
    $pos = view.state.doc.resolve(view.posAtDOM(content, 0));
  } catch {
    return;
  }
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d);
    if (node.type.name !== 'taskItem') continue;
    view.dispatch(
      view.state.tr.setNodeMarkup($pos.before(d), undefined, {
        ...node.attrs,
        checked: !node.attrs.checked,
      }),
    );
    return;
  }
}
