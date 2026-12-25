'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useKbd } from '@/lib/keys';
import { Dialog, DialogContent } from '../ui/dialog';

/** Kürzel nach Abschnitten; „Mod“ wird als Strg bzw. ⌘ angezeigt. */
const SECTIONS: { id: string; items: { keys: string; id: string }[] }[] = [
  {
    id: 'general',
    items: [
      { keys: 'Mod+K', id: 'search' },
      { keys: 'Mod+Alt+N', id: 'newPage' },
      { keys: 'Mod+Shift+Space', id: 'capture' },
      { keys: 'Mod+\\', id: 'toggleSidebar' },
      { keys: 'Mod+Shift+L', id: 'theme' },
      { keys: 'Mod+L', id: 'copyLink' },
      { keys: 'Mod+Shift+D', id: 'duplicatePage' },
      { keys: 'Mod+Shift+U', id: 'parentPage' },
      { keys: 'Mod+[ / Mod+]', id: 'backForward' },
      { keys: 'Mod+P', id: 'print' },
      { keys: 'Mod+Alt+P', id: 'present' },
      { keys: 'Mod+/', id: 'shortcuts' },
    ],
  },
  {
    id: 'sidebar',
    items: [
      { keys: '↑ / ↓', id: 'treeMove' },
      { keys: '← / →', id: 'treeFold' },
      { keys: 'Enter', id: 'treeOpen' },
      { keys: 'F2', id: 'rename' },
      { keys: 'Mod+D', id: 'duplicate' },
      { keys: 'Mod+Shift+↑ / ↓', id: 'reorder' },
      { keys: 'Mod+Del', id: 'trash' },
    ],
  },
  {
    id: 'editor',
    items: [
      { keys: 'Mod+B', id: 'bold' },
      { keys: 'Mod+I', id: 'italic' },
      { keys: 'Mod+U', id: 'underline' },
      { keys: 'Mod+Shift+S', id: 'strike' },
      { keys: 'Mod+E', id: 'code' },
      { keys: 'Mod+Z', id: 'undo' },
      { keys: 'Mod+Shift+Z', id: 'redo' },
      { keys: 'Ctrl+H', id: 'find' },
      { keys: 'Mod+D', id: 'duplicateBlock' },
      { keys: 'Mod+Shift+↑ / ↓', id: 'moveBlock' },
      { keys: 'Mod+Alt+0', id: 'text' },
      { keys: 'Mod+Alt+1/2/3', id: 'heading' },
      { keys: 'Mod+Alt+4', id: 'todoAlt' },
      { keys: 'Mod+Alt+5', id: 'bulletAlt' },
      { keys: 'Mod+Alt+6', id: 'numberedAlt' },
      { keys: 'Mod+Alt+7', id: 'toggle' },
      { keys: 'Mod+Alt+8', id: 'codeBlock' },
      { keys: 'Mod+Enter', id: 'checkOrToggle' },
      { keys: 'Mod+Shift+7', id: 'numbered' },
      { keys: 'Mod+Shift+8', id: 'bullet' },
      { keys: 'Mod+Shift+9', id: 'todo' },
      { keys: '/', id: 'slash' },
      { keys: '# ## ###', id: 'mdHeading' },
      { keys: '- oder *', id: 'mdBullet' },
      { keys: '1.', id: 'mdNumbered' },
      { keys: '[]', id: 'mdTodo' },
      { keys: '>', id: 'mdToggle' },
      { keys: '"', id: 'mdQuote' },
      { keys: '```', id: 'mdCode' },
      { keys: '---', id: 'mdDivider' },
    ],
  },
];

/** Öffnet die Übersicht der Tastaturkürzel (z. B. aus dem Profil-Menü). */
export const OPEN_SHORTCUTS_EVENT = 'jotion:shortcuts';

/** Übersicht der Tastaturkürzel (Strg/Cmd + /). */
export function ShortcutsDialog() {
  const t = useTranslations('shortcuts');
  const kbd = useKbd();
  // „Mod+[ / Mod+]“: jeden Teil einzeln umwandeln
  const showKeys = (keys: string) =>
    keys
      .split(' / ')
      .map((k) => (k.startsWith('Mod') || k === 'Del' || k.endsWith('Del') ? kbd(k) : k))
      .join(' / ');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, onOpen);
    };
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={t('title')} className="max-w-[480px]">
        <div className="max-h-[65vh] overflow-y-auto" data-testid="shortcuts-list">
          {SECTIONS.map((sec) => (
            <section key={sec.id} className="mb-3">
              <h3 className="mb-1 text-[12px] font-medium uppercase text-fg-subtle">
                {t(`sections.${sec.id}`)}
              </h3>
              <dl className="divide-y divide-border">
                {sec.items.map((s) => (
                  <div
                    key={`${sec.id}-${s.id}`}
                    className="flex items-center justify-between gap-3 py-1.5 text-[14px]"
                  >
                    <dt className="text-fg-muted">{t(s.id)}</dt>
                    <dd>
                      <kbd className="whitespace-nowrap rounded border border-border bg-hover px-1.5 py-0.5 font-sans text-[12px]">
                        {s.keys.includes('Mod') || s.keys.includes('Del')
                          ? showKeys(s.keys)
                          : s.keys}
                      </kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
