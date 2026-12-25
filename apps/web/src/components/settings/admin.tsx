'use client';

import type { AdminSettingsDto, AdminStatusDto, AdminUserDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, DatabaseBackup, XCircle } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { useMe } from '../app/providers';
import { AdminFeedback } from './admin-feedback';
import { AdminUpdate, UpdateCheckButton } from './admin-update';
import { ConfirmDialog } from './account-delete';
import { ServerInvites } from './server-invites';
import { Select } from '@/components/ui/select';

const KEY = ['admin'] as const;

function bytes(n: number, f: ReturnType<typeof useFormatter>) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${f.number(v, { maximumFractionDigits: i ? 1 : 0 })} ${units[i]}`;
}

/** Phase 12: Server-Einstellungen für Instanz-Admins (Zustand, Sicherungen, Konten). */
export function AdminSettings() {
  const t = useTranslations('admin');
  const f = useFormatter();
  const qc = useQueryClient();
  const me = useMe();
  /** 1.3.13: Version, auf die gerade aktualisiert wird (Fortschritt, Neuladen danach) */
  const [updatingTo, setUpdatingTo] = useState<string | null>(null);
  const status = useQuery({
    queryKey: [...KEY, 'status'],
    queryFn: () => apiGet<AdminStatusDto>('/admin/status'),
    refetchInterval: (q) => {
      const d = q.state.data;
      if (updatingTo || d?.updater.requested || d?.updater.job?.state === 'running') return 3000;
      return d?.backups.requested ? 5000 : 30_000;
    },
    // Während des Updates startet die API neu: weiter abfragen, ohne lange Pausen
    retry: (n) => (updatingTo ? true : n < 3),
    retryDelay: (n) => (updatingTo ? 3000 : Math.min(1000 * 2 ** n, 30_000)),
  });
  const users = useQuery({
    queryKey: [...KEY, 'users'],
    queryFn: () => apiGet<AdminUserDto[]>('/admin/users'),
  });
  const backup = useMutation({
    mutationFn: () => apiPost('/admin/backups'),
    onSuccess: () => {
      toast.success(t('backupRequested'));
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: object }) =>
      apiPatch(`/admin/users/${id}`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: KEY }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const settings = useQuery({
    queryKey: [...KEY, 'settings'],
    queryFn: () => apiGet<AdminSettingsDto>('/admin/settings'),
  });
  const saveSettings = useMutation({
    mutationFn: (body: AdminSettingsDto) => apiPatch('/admin/settings', body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: KEY }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean; deleted?: boolean }) =>
      approve ? apiPost(`/admin/users/${id}/approve`) : apiDelete(`/admin/users/${id}`),
    onSuccess: (_d, v) => {
      toast.success(v.approve ? t('approved') : v.deleted ? t('userDeleted') : t('rejected'));
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  /** Rückfrage vor Admin-Recht, Löschen und Ablehnen */
  const [confirm, setConfirm] = useState<
    | { kind: 'admin'; user: AdminUserDto; value: boolean }
    | { kind: 'delete' | 'reject'; user: AdminUserDto }
    | null
  >(null);
  const s = status.data;

  return (
    <div className="flex flex-col gap-8" data-testid="admin-settings">
      <section>
        <h2 className="text-[15px] font-semibold">{t('status')}</h2>
        {s && (
          <div className="mt-3 grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
            <div className="rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-fg-muted">{t('version', { version: s.version })}</span>
                {s.updateCheck &&
                  !updatingTo &&
                  !s.updater.requested &&
                  s.updater.job?.state !== 'running' && <UpdateCheckButton />}
              </div>
              <AdminUpdate
                status={s}
                offline={status.isError || status.failureCount > 0}
                waitingFor={updatingTo}
                onWaitingFor={setUpdatingTo}
              />
              <ul className="mt-2 space-y-1">
                {Object.entries(s.checks).map(([k, c]) => (
                  <li
                    key={k}
                    className="flex items-center gap-1.5"
                    data-testid="admin-check"
                    data-status={c.status}
                  >
                    {c.status === 'ok' ? (
                      <CheckCircle2 className="size-4 text-[var(--c-green)]" />
                    ) : (
                      <XCircle className="size-4 text-[var(--c-red)]" />
                    )}
                    {t(`checks.${k}`)}
                    {c.message && <span className="text-fg-subtle">({c.message})</span>}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-md border border-border p-3">
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                {(['users', 'workspaces', 'pages', 'databases', 'files'] as const).map((k) => (
                  <div key={k} className="contents">
                    <dt className="text-fg-muted">{t(`counts.${k}`)}</dt>
                    <dd>{f.number(s.counts[k])}</dd>
                  </div>
                ))}
                <dt className="text-fg-muted">{t('filesSize')}</dt>
                <dd>{bytes(s.storage.filesBytes, f)}</dd>
                <dt className="text-fg-muted">{t('databaseSize')}</dt>
                <dd>{bytes(s.storage.databaseBytes, f)}</dd>
              </dl>
            </div>
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center gap-3">
          <h2 className="text-[15px] font-semibold">{t('backups')}</h2>
          <button
            type="button"
            onClick={() => backup.mutate()}
            disabled={!s?.backups.available || s.backups.requested || backup.isPending}
            className="ml-auto flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-[13px] hover:bg-hover disabled:opacity-50"
            data-testid="admin-backup-now"
          >
            <DatabaseBackup className="size-4" />
            {s?.backups.requested ? t('backupRunning') : t('backupNow')}
          </button>
        </div>
        <p className="mt-1 text-[13px] text-fg-muted">{t('backupsHint')}</p>
        {s && !s.backups.available && (
          <p className="mt-2 text-[13px] text-[var(--c-red)]">{t('backupsUnavailable')}</p>
        )}
        {s?.backups.last && (
          <p
            className={cn(
              'mt-2 text-[13px]',
              s.backups.last.ok ? 'text-fg-muted' : 'text-[var(--c-red)]',
            )}
          >
            {s.backups.last.ok
              ? t('lastOk', {
                  date: f.dateTime(new Date(s.backups.last.at), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })
              : t('lastFailed', { error: s.backups.last.error ?? '' })}
          </p>
        )}
        <ul className="mt-3 divide-y divide-border rounded-md border border-border text-[13px]">
          {s?.backups.list.length === 0 && (
            <li className="px-3 py-2 text-fg-muted">{t('noBackups')}</li>
          )}
          {s?.backups.list.slice(0, 20).map((b) => (
            <li
              key={b.name}
              className="flex items-center gap-3 px-3 py-2"
              data-testid="admin-backup"
            >
              <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{b.name}</span>
              <span className="text-fg-muted">
                {t(`triggers.${b.trigger}`, { fallback: b.trigger })}
              </span>
              <span className="w-20 text-right text-fg-muted">{bytes(b.size, f)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-fg-subtle">
          {t(s?.deployment === 'homeassistant' ? 'restoreHintHa' : 'restoreHint')}
        </p>
      </section>

      <section>
        <h2 className="text-[15px] font-semibold">{t('users')}</h2>
        <label className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
          {t('registration')}
          <Select
            className="h-7 rounded-md border border-border bg-bg px-2"
            value={settings.data?.registration ?? 'approval'}
            disabled={!settings.data || saveSettings.isPending}
            onChange={(e) =>
              saveSettings.mutate({
                registration: e.target.value as AdminSettingsDto['registration'],
              })
            }
            data-testid="admin-registration"
          >
            <option value="approval">{t('registrationApproval')}</option>
            <option value="closed">{t('registrationClosed')}</option>
          </Select>
        </label>
        <p className="mt-1 text-[12px] text-fg-subtle">{t('registrationHint')}</p>
        <ServerInvites />
        <ul className="mt-3 divide-y divide-border rounded-md border border-border text-[13px]">
          {users.data?.map((u) => (
            <li
              key={u.id}
              className="flex flex-wrap items-center gap-3 px-3 py-2"
              data-testid="admin-user"
              data-email={u.email}
            >
              <div className="min-w-0 flex-1">
                <div
                  className={cn(
                    'truncate font-medium',
                    u.disabled && 'text-fg-subtle line-through',
                  )}
                >
                  {u.name} <span className="font-normal text-fg-muted">{u.email}</span>
                </div>
                <div className="text-[12px] text-fg-subtle">
                  {u.lastSeenAt
                    ? t('lastSeen', {
                        date: f.dateTime(new Date(u.lastSeenAt), { dateStyle: 'medium' }),
                      })
                    : t('neverSeen')}
                  {' · '}
                  {t('workspaces', { count: u.workspaces })}
                </div>
              </div>
              {u.pending ? (
                <>
                  <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[12px] text-accent">
                    {t('pending')}
                  </span>
                  <button
                    type="button"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: u.id, approve: true })}
                    className="h-7 rounded-md bg-accent px-2 text-white hover:opacity-90 disabled:opacity-40"
                    data-testid="admin-user-approve"
                  >
                    {t('approve')}
                  </button>
                  <button
                    type="button"
                    disabled={decide.isPending}
                    onClick={() => setConfirm({ kind: 'reject', user: u })}
                    className="h-7 rounded-md border border-border px-2 hover:bg-hover disabled:opacity-40"
                    data-testid="admin-user-reject"
                  >
                    {t('reject')}
                  </button>
                </>
              ) : (
                <>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      role="switch"
                      className="jt-switch"
                      checked={u.isAdmin}
                      disabled={u.id === me.user.id}
                      onChange={(e) =>
                        setConfirm({ kind: 'admin', user: u, value: e.target.checked })
                      }
                      data-testid="admin-user-admin"
                    />
                    {t('isAdmin')}
                  </label>
                  <button
                    type="button"
                    disabled={u.id === me.user.id}
                    onClick={() => update.mutate({ id: u.id, body: { disabled: !u.disabled } })}
                    className="h-7 rounded-md border border-border px-2 hover:bg-hover disabled:opacity-40"
                    data-testid="admin-user-toggle"
                  >
                    {u.disabled ? t('enable') : t('disable')}
                  </button>
                  <button
                    type="button"
                    disabled={u.id === me.user.id}
                    onClick={() => setConfirm({ kind: 'delete', user: u })}
                    className="h-7 rounded-md border border-red-500/40 px-2 text-red-600 hover:bg-red-500/10 disabled:opacity-40 dark:text-red-400"
                    data-testid="admin-user-delete"
                  >
                    {t('deleteUser')}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <AdminFeedback />

      {confirm && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setConfirm(null)}
          title={
            confirm.kind === 'admin'
              ? t(confirm.value ? 'makeAdminTitle' : 'removeAdminTitle')
              : confirm.kind === 'delete'
                ? t('deleteUserTitle')
                : t('rejectTitle')
          }
          description={
            confirm.kind === 'admin'
              ? t(confirm.value ? 'makeAdminText' : 'removeAdminText', { name: confirm.user.name })
              : confirm.kind === 'delete'
                ? t('deleteUserText', { name: confirm.user.name, email: confirm.user.email })
                : t('rejectConfirm', { name: confirm.user.name })
          }
          confirmLabel={
            confirm.kind === 'admin'
              ? t(confirm.value ? 'makeAdmin' : 'removeAdmin')
              : confirm.kind === 'delete'
                ? t('deleteUser')
                : t('reject')
          }
          destructive={confirm.kind !== 'admin' || !confirm.value}
          pending={update.isPending || decide.isPending}
          onConfirm={() => {
            const c = confirm;
            setConfirm(null);
            if (c.kind === 'admin') update.mutate({ id: c.user.id, body: { isAdmin: c.value } });
            else decide.mutate({ id: c.user.id, approve: false, deleted: c.kind === 'delete' });
          }}
        />
      )}
    </div>
  );
}
