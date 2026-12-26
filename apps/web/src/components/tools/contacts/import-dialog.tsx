'use client';

import { MAX_VCARD_CHARS, readVcard, type ContactImportDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { FileUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent } from '../../ui/dialog';
import { PendingIcon } from '../../ui/pending';
import { ContactAvatar } from './contact-avatar';
import { primaryButton } from './contact-dialog';
import { useImportContacts } from './use-contacts';

/** Mit Bildern werden Dateien groß; übertragen wird nur der Text */
const MAX_FILE = 50 * 1024 * 1024;

/** vCard wählen, ansehen, was drinsteht, und übernehmen; Doppelte sind abgewählt */
export function ImportDialog({ ws, onClose }: { ws: string; onClose: () => void }) {
  const t = useTranslations('contacts');
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [vcf, setVcf] = useState('');
  const [found, setFound] = useState<ContactImportDto['entries'] | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const load = useImportContacts(ws);

  const read = async (file: File | undefined) => {
    if (!file || reading) return;
    if (file.size > MAX_FILE) return void toast.error(t('tooBig'));
    setReading(true);
    try {
      const text = readVcard(new Uint8Array(await file.arrayBuffer()));
      if (text.length > MAX_VCARD_CHARS) return void toast.error(t('tooBig'));
      if (!/BEGIN:VCARD/i.test(text)) return void toast.error(t('noVcard'));
      const { entries } = await load.mutateAsync({ vcf: text, dryRun: true });
      setVcf(text);
      setFound(entries);
      setPicked(new Set(entries.filter((e) => !e.duplicate).map((e) => e.index)));
    } catch {
      /* gemeldet in useImportContacts */
    } finally {
      setReading(false);
    }
  };
  const toggle = (i: number) => {
    const next = new Set(picked);
    if (!next.delete(i)) next.add(i);
    setPicked(next);
  };
  const save = () =>
    load.mutate(
      { vcf, only: [...picked] },
      {
        onSuccess: ({ created }) => {
          toast.success(t('imported', { count: created }));
          onClose();
        },
      },
    );
  const duplicates = found?.filter((e) => e.duplicate).length ?? 0;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('importTitle')}
        description={
          found ? t('importFound', { count: found.length, duplicates }) : t('importHint')
        }
        className="max-w-[500px]"
        data-testid="contacts-import"
      >
        {!found ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void read(e.dataTransfer.files[0]);
            }}
            aria-busy={reading}
            className={cn(
              'flex h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border text-[14px] text-fg-muted transition-colors hover:bg-hover',
              over && 'border-accent bg-hover',
            )}
          >
            <PendingIcon busy={reading} icon={FileUp} className="size-6" />
            {t('chooseFile')}
          </button>
        ) : (
          <>
            <ul className="-mx-2 max-h-[46dvh] overflow-y-auto" data-testid="contacts-import-list">
              {found.map((e) => (
                <li key={e.index} className="[content-visibility:auto]">
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 py-1 hover:bg-hover">
                    <input
                      type="checkbox"
                      checked={picked.has(e.index)}
                      onChange={() => toggle(e.index)}
                      className="size-4 shrink-0 accent-[var(--accent)] touch:size-5"
                      data-testid="contacts-import-entry"
                      data-name={e.name}
                    />
                    <ContactAvatar contact={{ name: e.name, color: null, icon: null }} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">{e.name}</span>
                      <span
                        className={cn(
                          'block truncate text-[12px] text-fg-muted',
                          e.duplicate && 'text-[var(--c-orange)]',
                        )}
                      >
                        {e.duplicate
                          ? t(e.duplicate.id ? 'exists' : 'twice', { name: e.duplicate.name })
                          : (e.phone ?? e.email ?? '')}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg px-3 text-[14px] text-fg-muted hover:bg-hover touch:h-11"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={!picked.size || load.isPending}
                aria-busy={load.isPending}
                onClick={save}
                className={primaryButton}
                data-testid="contacts-import-save"
              >
                {t('importSave', { count: picked.size })}
              </button>
            </div>
          </>
        )}
        <input
          ref={input}
          type="file"
          accept=".vcf,text/vcard,text/x-vcard"
          hidden
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = '';
          }}
          data-testid="contacts-import-file"
        />
      </DialogContent>
    </Dialog>
  );
}
