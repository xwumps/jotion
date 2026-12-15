'use client';

import { SHARE_LINK_LEVELS, type ShareLinkDto, type ShareLinkLevel } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation } from '@tanstack/react-query';
import { Check, ChevronRight, Globe, Link2, Plus, Trash2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { relativeTime } from '@/lib/format';
import { useFlash } from '../ui/pending';
import { Select } from '@/components/ui/select';

const selectCls =
  'h-7 rounded-md border border-border bg-bg px-1.5 text-[13px] outline-none focus:border-accent disabled:opacity-60';

const DAY = 86_400_000;

/** Ende des gewählten Tages (lokale Zeit) als ISO-Zeitpunkt */
function endOfDay(date: string): string {
  const d = new Date(`${date}T23:59:59`);
  return d.toISOString();
}

/**
 * 1.3.8: Freigabelinks einer Seite. Jeder Link vergibt eine Stufe (ansehen, kommentieren,
 * bearbeiten), kann ablaufen und zeigt die Gäste, die ihn geöffnet haben.
 */
export function ShareLinks({
  pageId,
  links,
  done,
}: {
  pageId: string;
  links: ShareLinkDto[];
  done: () => void;
}) {
  const t = useTranslations('sharing');
  const create = useMutation({
    mutationFn: (level: ShareLinkLevel) =>
      apiPost<ShareLinkDto>(`/pages/${pageId}/share-links`, { level }),
    onSuccess: (link) => {
      done();
      void navigator.clipboard?.writeText(link.url).then(
        () => toast.success(t('linkCreatedCopied')),
        () => undefined,
      );
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="border-t border-border pt-3" data-testid="share-links">
      <div className="flex items-center gap-2">
        <Globe className="size-4 text-fg-muted" />
        <span className="flex-1">{t('links')}</span>
        <button
          type="button"
          onClick={() => create.mutate('view')}
          disabled={create.isPending}
          className="flex h-7 items-center gap-1 rounded-md px-2 text-[13px] text-accent hover:bg-hover disabled:opacity-50"
          data-testid="share-link-create"
        >
          <Plus className="size-3.5" />
          {t('createLink')}
        </button>
      </div>
      {links.length === 0 ? (
        <p className="mt-1 text-[12px] text-fg-subtle">{t('linksHint')}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {links.map((l) => (
            <LinkRow key={l.id} link={l} done={done} />
          ))}
        </ul>
      )}
    </div>
  );
}

function LinkRow({ link, done }: { link: ShareLinkDto; done: () => void }) {
  const t = useTranslations('sharing');
  const locale = useLocale();
  const [copied, flashCopied] = useFlash();
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [pickDate, setPickDate] = useState(false);
  const update = useMutation({
    mutationFn: (body: {
      level?: ShareLinkLevel;
      label?: string | null;
      expiresAt?: string | null;
    }) => apiPatch<ShareLinkDto>(`/share-links/${link.id}`, body),
    onSuccess: () => done(),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => apiDelete(`/share-links/${link.id}`),
    onSuccess: () => done(),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const removeGuest = useMutation({
    mutationFn: (userId: string) => apiDelete(`/share-links/${link.id}/guests/${userId}`),
    onSuccess: () => done(),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const expiry = link.expiresAt ? 'set' : 'never';
  const onExpiry = (v: string) => {
    if (v === 'never') update.mutate({ expiresAt: null });
    else if (v === 'pick') setPickDate(true);
    else if (v !== 'set')
      update.mutate({ expiresAt: new Date(Date.now() + Number(v) * DAY).toISOString() });
  };
  const copy = () =>
    void navigator.clipboard.writeText(link.url).then(() => {
      flashCopied();
      toast.success(t('linkCopied'));
    });

  return (
    <li
      className="rounded-lg border border-border p-2"
      data-testid="share-link"
      data-level={link.level}
    >
      <div className="flex items-center gap-1.5">
        <input
          defaultValue={link.label ?? ''}
          placeholder={t('labelPlaceholder')}
          maxLength={100}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim() || null;
            if (v !== link.label) update.mutate({ label: v });
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-[13px] outline-none hover:bg-hover focus:bg-hover"
          aria-label={t('labelPlaceholder')}
          data-testid="share-link-label"
        />
        <button
          type="button"
          onClick={() => {
            if (window.confirm(t('deleteLinkConfirm'))) remove.mutate();
          }}
          className="jt-hit rounded p-1 text-fg-muted hover:bg-hover hover:text-[var(--c-red)]"
          aria-label={t('deleteLink')}
          title={t('deleteLink')}
          data-testid="share-link-delete"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <div className="mt-1 flex items-center gap-1.5">
        <input
          readOnly
          value={link.url}
          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-hover px-2 text-[12px]"
          data-testid="share-link-url"
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          type="button"
          onClick={copy}
          className="flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[12px] hover:bg-hover"
          data-testid="share-link-copy"
        >
          {copied ? (
            <Check className="size-3.5 text-[var(--c-green)]" />
          ) : (
            <Link2 className="size-3.5" />
          )}
          {t('copy')}
        </button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <Select
          className={selectCls}
          value={link.level}
          onChange={(e) => update.mutate({ level: e.target.value as ShareLinkLevel })}
          aria-label={t('levelLabel')}
          data-testid="share-link-level"
        >
          {SHARE_LINK_LEVELS.map((l) => (
            <option key={l} value={l}>
              {t(`linkLevel.${l}`)}
            </option>
          ))}
        </Select>
        {pickDate ? (
          <span className="flex items-center gap-1">
            <input
              type="date"
              className={selectCls}
              min={new Date(Date.now() + DAY).toISOString().slice(0, 10)}
              onChange={(e) => {
                if (!e.currentTarget.value) return;
                update.mutate({ expiresAt: endOfDay(e.currentTarget.value) });
                setPickDate(false);
              }}
              aria-label={t('expiryPick')}
              data-testid="share-link-date"
            />
            <button
              type="button"
              onClick={() => setPickDate(false)}
              className="rounded p-1 text-fg-muted hover:bg-hover"
              aria-label={t('cancel')}
            >
              <X className="size-3.5" />
            </button>
          </span>
        ) : (
          <Select
            className={selectCls}
            value={expiry}
            onChange={(e) => onExpiry(e.target.value)}
            aria-label={t('expiryLabel')}
            data-testid="share-link-expiry"
          >
            <option value="never">{t('expiryNever')}</option>
            {link.expiresAt && (
              <option value="set">
                {t(link.expired ? 'expiredOn' : 'expiresOn', {
                  date: dateFmt.format(new Date(link.expiresAt)),
                })}
              </option>
            )}
            {[1, 7, 30].map((d) => (
              <option key={d} value={String(d)}>
                {t('expiryDays', { count: d })}
              </option>
            ))}
            <option value="pick">{t('expiryPick')}</option>
          </Select>
        )}
        {link.expired && (
          <span
            className="rounded bg-[var(--c-red-bg,rgba(224,62,62,0.1))] px-1.5 text-[12px] text-[var(--c-red)]"
            data-testid="share-link-expired"
          >
            {t('expired')}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={() => setGuestsOpen((o) => !o)}
        disabled={link.guests.length === 0}
        className="mt-1.5 flex items-center gap-1 rounded px-1 text-[12px] text-fg-muted hover:bg-hover disabled:hover:bg-transparent"
        aria-expanded={guestsOpen}
        data-testid="share-link-guests-toggle"
      >
        {link.guests.length > 0 && (
          <ChevronRight className={cn('size-3 transition-transform', guestsOpen && 'rotate-90')} />
        )}
        {t('guestCount', { count: link.guests.length })}
      </button>
      {guestsOpen && link.guests.length > 0 && (
        <ul className="mt-1 flex flex-col gap-0.5" data-testid="share-link-guests">
          {link.guests.map((g) => (
            <li
              key={g.userId}
              className="flex items-center gap-2 rounded px-1 py-0.5 text-[13px] hover:bg-hover"
              data-testid="share-link-guest"
            >
              <span className="min-w-0 flex-1 truncate">{g.name}</span>
              <span className="shrink-0 text-[11px] text-fg-subtle">
                {t('lastSeen', { time: relativeTime(g.lastSeenAt, locale) })}
              </span>
              <button
                type="button"
                onClick={() => removeGuest.mutate(g.userId)}
                className="rounded px-1 text-[12px] text-fg-muted hover:bg-pressed hover:text-[var(--c-red)]"
                data-testid="share-link-guest-remove"
              >
                {t('remove')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
