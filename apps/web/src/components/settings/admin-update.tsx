'use client';

import { compareVersions, type AdminStatusDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiPost, errorMessage } from '@/lib/api-client';
import { ConfirmDialog } from './account-delete';

/**
 * 1.3.13: Hinweis auf ein neues Release mit Knopf „Jetzt aktualisieren“. Der Update-Dienst
 * führt scripts/update.sh aus (mit Sicherung vorher); die Seite zeigt den Fortschritt und lädt
 * neu, sobald die neue Version läuft.
 */
export function AdminUpdate({
  status,
  offline,
  waitingFor,
  onWaitingFor,
}: {
  status: AdminStatusDto;
  /** Statusabfrage schlägt gerade fehl (während des Updates startet Jotion neu) */
  offline: boolean;
  /** Version, auf die gerade aktualisiert wird (aus dieser Sitzung gestartet) */
  waitingFor: string | null;
  onWaitingFor: (version: string | null) => void;
}) {
  const t = useTranslations('admin');
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const { update, updater, version } = status;
  const job = updater.job;
  const running = updater.requested || job?.state === 'running' || !!waitingFor;
  const failed =
    !running && job?.state === 'failed' && !!job.target && compareVersions(job.target, version) > 0;

  const start = useMutation({
    mutationFn: (v: string) => apiPost<{ version: string }>('/admin/update', { version: v }),
    onSuccess: (r) => {
      onWaitingFor(r.version);
      void qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  // Neue Version läuft und alle Dienste sind gestartet: Seite neu laden, damit auch die
  // Oberfläche aktuell ist
  useEffect(() => {
    if (!waitingFor || offline) return;
    if (compareVersions(version, waitingFor) >= 0 && job?.state !== 'running') {
      onWaitingFor(null);
      toast.success(t('updateDone', { version }));
      const id = window.setTimeout(() => window.location.reload(), 1500);
      return () => window.clearTimeout(id);
    }
    if (job?.state === 'failed' && job.target === waitingFor) {
      onWaitingFor(null);
      toast.error(t('updateFailed'));
    }
  }, [waitingFor, offline, version, job?.state, job?.target, onWaitingFor, t]);

  const reasonHint =
    status.deployment === 'homeassistant'
      ? t('updateHowHa')
      : updater.reason === 'source'
        ? t('updateHowSource')
        : updater.reason === 'disabled'
          ? t('updateHowDisabled')
          : t('updateHow');

  if (running) {
    const target = waitingFor ?? job?.target ?? update?.latest ?? '';
    return (
      <div
        className="mt-2 rounded-md bg-accent/10 px-2 py-1.5 text-[13px]"
        data-testid="admin-update-progress"
      >
        <div className="flex items-center gap-1.5 font-medium">
          <Loader2 className="size-4 animate-spin" />
          {t('updateRunning', { version: target })}
        </div>
        <div className="text-fg-muted">{offline ? t('updateRestarting') : t('updateWait')}</div>
        <UpdateLog lines={updater.log} />
      </div>
    );
  }

  return (
    <>
      {failed && job && (
        <div
          className="mt-2 rounded-md bg-red-500/10 px-2 py-1.5 text-[13px] text-red-700 dark:text-red-300"
          data-testid="admin-update-failed"
        >
          <div className="font-medium">{t('updateFailedTo', { version: job.target })}</div>
          {job.error && <div>{job.error}</div>}
          <div className="text-fg-muted">{t('updateFailedHint')}</div>
          <UpdateLog lines={updater.log} />
        </div>
      )}
      {update?.available && (
        <div
          className="mt-2 rounded-md bg-accent/10 px-2 py-1.5 text-[13px]"
          data-testid="admin-update"
        >
          <a
            href={update.url}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent hover:underline"
          >
            {t('updateAvailable', { version: update.latest })}
          </a>
          {updater.available ? (
            <>
              <div className="text-fg-muted">{t('updateOneClick')}</div>
              <button
                type="button"
                onClick={() => setConfirm(true)}
                disabled={start.isPending}
                className="mt-1.5 flex h-7 items-center gap-1.5 rounded-md bg-accent px-2.5 text-white hover:opacity-90 disabled:opacity-50"
                data-testid="admin-update-start"
              >
                <Download className="size-4" />
                {t('updateNow')}
              </button>
            </>
          ) : (
            <div className="text-fg-muted">{reasonHint}</div>
          )}
        </div>
      )}
      {confirm && update && (
        <ConfirmDialog
          open
          onOpenChange={setConfirm}
          title={t('updateConfirmTitle', { version: update.latest })}
          description={t('updateConfirmText')}
          confirmLabel={t('updateNow')}
          pending={start.isPending}
          onConfirm={() => {
            setConfirm(false);
            start.mutate(update.latest);
          }}
        />
      )}
    </>
  );
}

/** "Nach Updates suchen": die tägliche Prüfung nicht abwarten, z. B. kurz nach einem Release */
export function UpdateCheckButton() {
  const t = useTranslations('admin');
  const qc = useQueryClient();
  const check = useMutation({
    mutationFn: () => apiPost<NonNullable<AdminStatusDto['update']>>('/admin/update/check'),
    onSuccess: (r) => {
      if (r.available) toast.success(t('updateAvailable', { version: r.latest }));
      else toast.success(t('updateNone'));
      void qc.invalidateQueries({ queryKey: ['admin', 'status'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <button
      type="button"
      onClick={() => check.mutate()}
      disabled={check.isPending}
      className="ml-auto flex h-7 shrink-0 items-center gap-1 rounded-md border border-border px-1.5 text-[12px] hover:bg-hover disabled:opacity-50 touch:h-9"
      data-testid="admin-update-check"
    >
      <RefreshCw className={cn('size-3.5', check.isPending && 'animate-spin')} />
      {check.isPending ? t('updateChecking') : t('updateCheck')}
    </button>
  );
}

function UpdateLog({ lines }: { lines: string[] }) {
  const t = useTranslations('admin');
  if (lines.length === 0) return null;
  return (
    <details className="mt-1.5" data-testid="admin-update-log">
      <summary className="cursor-pointer text-fg-muted">{t('updateLog')}</summary>
      <pre className="mt-1 max-h-60 overflow-auto rounded bg-bg p-2 font-mono text-[11px] whitespace-pre-wrap text-fg">
        {lines.join('\n')}
      </pre>
    </details>
  );
}
