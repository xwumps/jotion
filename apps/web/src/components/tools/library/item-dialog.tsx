'use client';

import {
  hasLibraryTotal,
  LIBRARY_KINDS,
  LIBRARY_STATUSES,
  type LibraryItemDto,
  type LibraryKind,
  type LibraryStatus,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { localDay } from '../use-habits';
import { Cover, KIND_ICONS } from './cover';
import { useItemActions, useSaveItem } from './use-library';

export const primaryButton =
  'flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50 touch:h-11 [&_svg]:size-4';

export type DialogTarget =
  { item: LibraryItemDto } | { kind: Exclude<LibraryKind, 'link'>; title?: string };

/** Auswahl aus wenigen Möglichkeiten nebeneinander */
export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: React.ComponentType<{ className?: string }> }[];
  onChange: (v: T) => void;
  testId: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg bg-active p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-colors touch:h-9',
            o.value === value
              ? 'bg-bg-elevated font-medium text-fg shadow-sm'
              : 'text-fg-muted hover:text-fg',
          )}
          data-testid={`${testId}-${o.value}`}
        >
          {o.icon && <o.icon className="size-3.5" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Eintrag von Hand anlegen oder die Angaben eines vorhandenen ändern */
export function ItemDialog({
  ws,
  target,
  onClose,
}: {
  ws: string;
  target: DialogTarget;
  onClose: () => void;
}) {
  const t = useTranslations('library');
  const item = 'item' in target ? target.item : null;
  const [kind, setKind] = useState<LibraryKind>('item' in target ? target.item.kind : target.kind);
  const [title, setTitle] = useState(('item' in target ? item?.title : target.title) ?? '');
  const [author, setAuthor] = useState(item?.author ?? '');
  const [image, setImage] = useState(item?.image ?? '');
  const [total, setTotal] = useState(item?.total ? String(item.total) : '');
  const [status, setStatus] = useState<LibraryStatus>('later');
  const save = useSaveItem(ws);
  const { update } = useItemActions(ws);
  const kinds = LIBRARY_KINDS.filter((k) => k !== 'link' || item?.url);
  const busy = save.isPending || update.isPending;

  const submit = () => {
    if (!title.trim() || busy) return;
    const values = {
      title: title.trim(),
      author: author.trim() || null,
      image: image.trim() || null,
      total: hasLibraryTotal(kind) && total ? Math.max(1, Number(total)) : null,
    };
    if (item) update.mutate({ id: item.id, kind, ...values }, { onSuccess: onClose });
    else if (kind !== 'link')
      save.mutate(
        { kind, ...values, status, ...(status === 'done' ? { finishedOn: localDay() } : {}) },
        { onSuccess: onClose },
      );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={item ? t('edit') : t(`newTitle.${kind}`)}
        className="max-h-[84dvh] max-w-[540px] overflow-y-auto"
        data-testid="library-dialog"
      >
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-4"
        >
          <Segments
            label={t('kind')}
            value={kind}
            options={kinds.map((k) => ({ value: k, label: t(`kinds.${k}`), icon: KIND_ICONS[k] }))}
            onChange={setKind}
            testId="library-kind"
          />
          <div className="flex gap-5">
            <div className="hidden w-[116px] shrink-0 self-start sm:block">
              <Cover
                item={{
                  kind,
                  title: title || t('title'),
                  author: author || null,
                  image: /^https?:\/\/./.test(image.trim()) ? image.trim() : null,
                  siteName: null,
                }}
                className="w-full rounded-lg shadow-popover"
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <Field
                label={t('title')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={300}
                required
                autoFocus
                data-testid="library-title"
              />
              <Field
                label={t(`author.${kind}`)}
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                maxLength={200}
                data-testid="library-author"
              />
              {hasLibraryTotal(kind) && (
                <Field
                  label={t(kind === 'book' ? 'totalPages' : 'totalEpisodes')}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100_000}
                  value={total}
                  onChange={(e) => setTotal(e.target.value)}
                  data-testid="library-total"
                />
              )}
              <Field
                label={t('image')}
                type="url"
                value={image}
                onChange={(e) => setImage(e.target.value)}
                placeholder="https://"
                maxLength={2048}
                data-testid="library-image"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {!item && (
              <Segments
                label={t('shelves')}
                value={status}
                options={LIBRARY_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
                onChange={setStatus}
                testId="library-new-status"
              />
            )}
            <button
              type="submit"
              disabled={!title.trim() || busy}
              className={cn(primaryButton, 'ml-auto')}
              data-testid="library-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
