import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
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
          const onStart = (e: TouchEvent) => {
            if (!view.editable) return;
            const target = e.target as HTMLElement | null;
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
          view.dom.addEventListener('touchstart', onStart, { capture: true, passive: true });
          window.addEventListener('touchend', onEnd, true);
          window.addEventListener('touchcancel', onEnd, true);
          return {
            destroy() {
              view.dom.removeEventListener('touchstart', onStart, true);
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
