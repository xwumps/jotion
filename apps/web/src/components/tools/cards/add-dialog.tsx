'use client';

import {
  CARD_IMPORT_MAX,
  parseCardImport,
  type AddCardsDto,
  type AddCardsInput,
  type CardDeckDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { apiPost, errorMessage } from '@/lib/api-client';
import { qk } from '@/lib/query-keys';
import { Dialog, DialogContent } from '../../ui/dialog';
import { inputClass } from '../../ui/field';

const PREVIEW = 5;
const areaClass = cn(inputClass, 'h-auto resize-y py-2 leading-snug');
const submitClass =
  'h-9 rounded-lg bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50';

/** Karten eintragen: einzeln (bleibt offen für die nächste) oder als eingefügter Text */
export function AddCardsDialog({
  ws,
  deck,
  onClose,
}: {
  ws: string;
  deck: Pick<CardDeckDto, 'pageId' | 'title'>;
  onClose: () => void;
}) {
  const t = useTranslations('cards');
  const qc = useQueryClient();
  const [tab, setTab] = useState<'one' | 'import'>('one');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [text, setText] = useState('');
  const [reverse, setReverse] = useState(false);
  const [added, setAdded] = useState(0);
  const frontRef = useRef<HTMLTextAreaElement>(null);
  const parsed = useMemo(() => parseCardImport(text), [text]);
  const found = parsed.cards.slice(0, CARD_IMPORT_MAX);

  const add = useMutation({
    mutationFn: (input: AddCardsInput) =>
      apiPost<AddCardsDto>(`/pages/${deck.pageId}/cards`, input),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: qk.cards(ws) });
      if (tab === 'import') {
        toast.success(t('add.added', { count: res.added }));
        onClose();
        return;
      }
      setAdded((n) => n + res.added);
      setFront('');
      setBack('');
      frontRef.current?.focus();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const ready = !!front.trim() && !!back.trim() && !add.isPending;
  const submit = () => {
    if (ready) add.mutate({ cards: [{ front, back, reverse }] });
  };

  const both = (
    <label className="flex cursor-pointer items-center gap-2 text-[14px] text-fg-muted">
      <input
        type="checkbox"
        checked={reverse}
        onChange={(e) => setReverse(e.target.checked)}
        className="size-4 accent-[var(--accent)]"
        data-testid="cards-reverse"
      />
      {t('add.reverse')}
    </label>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('add.title')}
        description={t('add.to', { name: deck.title || t('untitled') })}
        className="top-[8vh] max-h-[84dvh] overflow-y-auto"
        data-testid="cards-add"
      >
        <div className="mb-4 flex gap-1" role="tablist">
          {(['one', 'import'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn(
                'h-8 rounded-full px-3 text-[14px]',
                tab === k ? 'bg-active font-medium' : 'text-fg-muted hover:bg-hover',
              )}
              data-testid={`cards-tab-${k}`}
            >
              {t(`add.tabs.${k}`)}
            </button>
          ))}
        </div>
        {tab === 'one' ? (
          <form
            method="post"
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
              e.preventDefault();
              submit();
            }}
          >
            <textarea
              ref={frontRef}
              value={front}
              onChange={(e) => setFront(e.target.value)}
              rows={2}
              maxLength={5000}
              placeholder={t('add.front')}
              aria-label={t('add.front')}
              className={areaClass}
              data-testid="cards-front"
            />
            <textarea
              value={back}
              onChange={(e) => setBack(e.target.value)}
              rows={4}
              maxLength={5000}
              placeholder={t('add.back')}
              aria-label={t('add.back')}
              className={areaClass}
              data-testid="cards-back"
            />
            {both}
            <div className="flex items-center justify-between gap-3">
              <span
                className="text-[13px] text-fg-muted"
                aria-live="polite"
                data-testid="cards-added"
              >
                {added > 0 && t('add.added', { count: added })}
              </span>
              <button
                type="submit"
                disabled={!ready}
                className={submitClass}
                data-testid="cards-submit"
              >
                {t('add.submit')}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={7}
              placeholder={t('add.paste')}
              aria-label={t('add.paste')}
              className={cn(areaClass, 'whitespace-pre')}
              data-testid="cards-import-text"
            />
            {!text.trim() ? (
              <p className="text-[13px] text-fg-subtle">{t('add.importHint')}</p>
            ) : (
              <div className="text-[13px]" data-testid="cards-preview">
                <p className="text-fg-muted">
                  {[
                    t('add.found', { count: parsed.cards.length }),
                    ...(parsed.skipped ? [t('add.skipped', { count: parsed.skipped })] : []),
                    ...(parsed.cards.length > found.length
                      ? [t('add.tooMany', { max: CARD_IMPORT_MAX })]
                      : []),
                  ].join(' · ')}
                </p>
                {found.length > 0 && (
                  <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
                    {found.slice(0, PREVIEW).map((c, i) => (
                      <li key={i} className="grid grid-cols-2 gap-3 px-3 py-1.5">
                        <span className="truncate font-medium">{c.front}</span>
                        <span className="truncate text-fg-muted">{c.back}</span>
                      </li>
                    ))}
                    {found.length > PREVIEW && (
                      <li className="px-3 py-1.5 text-fg-subtle">
                        {t('add.more', { count: found.length - PREVIEW })}
                      </li>
                    )}
                  </ul>
                )}
              </div>
            )}
            {both}
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!found.length || add.isPending}
                onClick={() =>
                  add.mutate({ cards: found.map((c) => ({ ...c, reverse })), lines: true })
                }
                className={submitClass}
                data-testid="cards-import"
              >
                {t('add.import', { count: found.length })}
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
