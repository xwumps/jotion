'use client';

import { useMutation } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';
import { Dialog, DialogContent } from '../ui/dialog';
import { Field, FormError } from '../ui/field';

export const dangerBtn =
  'inline-flex h-8 items-center gap-2 rounded-md border border-red-500/40 px-3 text-[14px] text-red-600 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-400';
const dangerSolid =
  'inline-flex h-8 items-center gap-2 rounded-md bg-red-600 px-3 text-[14px] text-white hover:bg-red-700 disabled:opacity-50';
const secondaryBtn =
  'inline-flex h-8 items-center gap-2 rounded-md border border-border px-3 text-[14px] hover:bg-hover disabled:opacity-50';

/** 1.3.6: eigenes Konto löschen, bestätigt mit Namen und Passwort. */
export function DeleteAccount({ name }: { name: string }) {
  const t = useTranslations('settings');
  const [open, setOpen] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: () => api('/auth/me', { method: 'DELETE', body: { confirmName, password } }),
    onSuccess: () => {
      window.location.href = '/login?deleted=1';
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const nameOk = confirmName.trim().toLowerCase() === name.trim().toLowerCase();

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setConfirmName('');
          setPassword('');
          setError(null);
        }
      }}
    >
      <button
        type="button"
        className={dangerBtn}
        onClick={() => setOpen(true)}
        data-testid="account-delete"
      >
        <Trash2 className="size-4" />
        {t('deleteAccount')}
      </button>
      <DialogContent title={t('deleteAccountTitle')} description={t('deleteAccountWarning')}>
        <form
          method="post"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            remove.mutate();
          }}
        >
          <Field
            label={t('deleteAccountName', { name })}
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
            autoFocus
            autoComplete="off"
            data-testid="account-delete-name"
          />
          <Field
            label={t('currentPassword')}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            data-testid="account-delete-password"
          />
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={secondaryBtn} onClick={() => setOpen(false)}>
              {t('cancel')}
            </button>
            <button
              type="submit"
              className={dangerSolid}
              disabled={remove.isPending || !nameOk || !password}
              data-testid="account-delete-confirm"
            >
              {t('deleteAccountSubmit')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Rückfrage vor folgenreichen Admin-Aktionen (Admin-Recht, Konto löschen). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  pending?: boolean;
}) {
  const t = useTranslations('settings');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description} data-testid="confirm-dialog">
        <div className="flex justify-end gap-2">
          <button type="button" className={secondaryBtn} onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </button>
          <button
            type="button"
            autoFocus
            className={
              destructive
                ? dangerSolid
                : 'inline-flex h-8 items-center rounded-md bg-accent px-3 text-[14px] text-white hover:opacity-90 disabled:opacity-50'
            }
            disabled={pending}
            onClick={onConfirm}
            data-testid="confirm-dialog-ok"
          >
            {confirmLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
