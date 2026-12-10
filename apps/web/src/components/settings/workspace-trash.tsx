'use client';

import type { DeletedWorkspaceDto, WorkspaceSummaryDto } from '@jotion/shared';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, apiGet, apiPost, errorMessage } from '@/lib/api-client';
import { qk } from '@/lib/query-keys';
import { PageIcon } from '../page/page-icon';
import { Field, FormError } from '../ui/field';

const dangerBtn =
  'inline-flex h-8 items-center gap-2 rounded-md border border-red-500/40 px-3 text-[14px] text-red-600 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-400';
const secondaryBtn =
  'inline-flex h-8 items-center gap-2 rounded-md border border-border px-3 text-[14px] hover:bg-hover disabled:opacity-50';

/** 1.2: Gefahrenbereich in den Workspace-Einstellungen (nur Owner). */
export function DeleteWorkspace({
  workspace,
  others,
}: {
  workspace: WorkspaceSummaryDto;
  others: WorkspaceSummaryDto[];
}) {
  const t = useTranslations('settings');
  const [open, setOpen] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: () =>
      api(`/workspaces/${workspace.id}`, { method: 'DELETE', body: { confirmName } }),
    onSuccess: () => {
      toast.success(t('workspaceDeleted'));
      window.location.href = others[0] ? `/w/${others[0].id}` : '/start';
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (!open)
    return (
      <button
        type="button"
        className={dangerBtn}
        onClick={() => setOpen(true)}
        data-testid="workspace-delete"
      >
        <Trash2 className="size-4" />
        {t('deleteWorkspace')}
      </button>
    );
  return (
    <form
      method="post"
      className="max-w-sm space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        remove.mutate();
      }}
    >
      <p className="text-[13px] text-fg-muted">
        {t('deleteWorkspaceConfirm', { name: workspace.name })}
      </p>
      <Field
        label={t('workspaceName')}
        value={confirmName}
        onChange={(e) => setConfirmName(e.target.value)}
        autoFocus
        data-testid="workspace-delete-name"
      />
      <FormError>{error}</FormError>
      <div className="flex gap-2">
        <button
          type="submit"
          className={dangerBtn}
          disabled={remove.isPending || confirmName.trim() !== workspace.name.trim()}
          data-testid="workspace-delete-confirm"
        >
          {t('deleteWorkspaceSubmit')}
        </button>
        <button type="button" className={secondaryBtn} onClick={() => setOpen(false)}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** 1.2: gelöschte Workspaces, in denen man Owner ist, mit "Wiederherstellen". */
export function DeletedWorkspaces({ emptyHidden = false }: { emptyHidden?: boolean }) {
  const t = useTranslations('settings');
  const format = useFormatter();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: qk.deletedWorkspaces,
    queryFn: () => apiGet<DeletedWorkspaceDto[]>('/workspaces/deleted'),
  });
  const restore = useMutation({
    mutationFn: (id: string) => apiPost<WorkspaceSummaryDto>(`/workspaces/${id}/restore`),
    onSuccess: (w) => {
      toast.success(t('workspaceRestored'));
      void qc.invalidateQueries({ queryKey: qk.deletedWorkspaces });
      window.location.href = `/w/${w.id}`;
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const rows = list.data ?? [];
  if (!rows.length)
    return emptyHidden ? null : (
      <p className="text-[13px] text-fg-muted">{t('noDeletedWorkspaces')}</p>
    );
  return (
    <div className="divide-y divide-border" data-testid="deleted-workspaces">
      {rows.map((w) => (
        <div key={w.id} className="flex items-center gap-3 py-2" data-testid="deleted-workspace">
          <PageIcon icon={w.icon} size={18} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px]">{w.name}</div>
            <div className="text-[12px] text-fg-muted">
              {t('purgeAt', {
                date: format.dateTime(new Date(w.purgeAt), { dateStyle: 'medium' }),
              })}
            </div>
          </div>
          <button
            type="button"
            className={secondaryBtn}
            disabled={restore.isPending}
            onClick={() => restore.mutate(w.id)}
            data-testid="workspace-restore"
          >
            <RotateCcw className="size-4" />
            {t('restoreWorkspace')}
          </button>
        </div>
      ))}
    </div>
  );
}

/** Für /start (außerhalb der App-Provider): gelöschte Workspaces mit eigenem Query-Client. */
export function StartDeletedWorkspaces() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <DeletedWorkspaces emptyHidden />
    </QueryClientProvider>
  );
}
