'use client';

import type { ServerInviteDto } from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPost, errorMessage } from '@/lib/api-client';

const KEY = ['admin', 'invites'] as const;
const input = 'h-8 rounded-md border border-border bg-bg px-2 text-[13px]';

/**
 * 1.3.6: Einladungslinks für den Server. Wer sich darüber registriert, ist sofort
 * freigeschaltet und bekommt einen eigenen Workspace, tritt aber keinem anderen bei.
 */
export function ServerInvites() {
  const t = useTranslations('admin');
  const locale = useLocale();
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [maxUses, setMaxUses] = useState(1);
  const [days, setDays] = useState(7);
  const [link, setLink] = useState<string | null>(null);
  const invites = useQuery({
    queryKey: KEY,
    queryFn: () => apiGet<ServerInviteDto[]>('/admin/invites'),
  });
  const create = useMutation({
    mutationFn: () =>
      apiPost<ServerInviteDto>('/admin/invites', {
        ...(note.trim() ? { note: note.trim() } : {}),
        maxUses,
        expiresInDays: days,
      }),
    onSuccess: (inv) => {
      setLink(inv.url ?? null);
      setNote('');
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => apiDelete(`/admin/invites/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: KEY }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const copy = async (url: string) => {
    await navigator.clipboard.writeText(url);
    toast.success(t('inviteCopied'));
  };

  return (
    <div className="mt-4 rounded-md border border-border p-3" data-testid="server-invites">
      <div className="text-[13px] font-medium">{t('serverInvite')}</div>
      <p className="mt-0.5 text-[12px] text-fg-subtle">{t('serverInviteHint')}</p>
      <div className="mt-3 flex flex-wrap items-end gap-2 text-[12px]">
        <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-fg-muted">
          {t('inviteNote')}
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder={t('inviteNotePlaceholder')}
            className={input}
            data-testid="server-invite-note"
          />
        </label>
        <label className="flex flex-col gap-1 text-fg-muted">
          {t('inviteUsesLabel')}
          <input
            type="number"
            min={1}
            max={50}
            value={maxUses}
            onChange={(e) => setMaxUses(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            className={`${input} w-20`}
          />
        </label>
        <label className="flex flex-col gap-1 text-fg-muted">
          {t('inviteDays')}
          <input
            type="number"
            min={1}
            max={30}
            value={days}
            onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
            className={`${input} w-20`}
          />
        </label>
        <button
          type="button"
          onClick={() => create.mutate()}
          disabled={create.isPending}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] text-white hover:opacity-90 disabled:opacity-50"
          data-testid="server-invite-create"
        >
          <Link2 className="size-3.5" />
          {t('createServerInvite')}
        </button>
      </div>
      {link && (
        <div className="mt-3 flex items-center gap-2 rounded-md bg-[var(--cb-green)] p-2">
          <code className="min-w-0 flex-1 truncate text-[12px]" data-testid="server-invite-link">
            {link}
          </code>
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-bg px-2 text-[12px] hover:bg-hover"
            onClick={() => void copy(link)}
          >
            <Copy className="size-3.5" />
            {t('copy')}
          </button>
        </div>
      )}
      {(invites.data?.length ?? 0) > 0 && (
        <ul className="mt-3 divide-y divide-border text-[13px]">
          {invites.data!.map((inv) => (
            <li
              key={inv.id}
              className="flex flex-wrap items-center gap-2 py-1.5"
              data-testid="server-invite"
            >
              <span className="min-w-0 flex-1 truncate">{inv.note || t('inviteNoNote')}</span>
              <span className="text-fg-muted">
                {t('inviteUsage', { uses: inv.uses, max: inv.maxUses })}
              </span>
              <span className="text-fg-subtle">
                {t('inviteUntil', { date: new Date(inv.expiresAt).toLocaleDateString(locale) })}
              </span>
              <button
                type="button"
                className="rounded-md px-2 py-1 text-fg-muted hover:bg-hover"
                onClick={() => revoke.mutate(inv.id)}
                data-testid="server-invite-revoke"
              >
                {t('revoke')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
