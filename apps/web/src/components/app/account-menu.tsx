'use client';

import { JotionMark } from '@jotion/ui';
import {
  ArrowRightLeft,
  Check,
  FileUp,
  Keyboard,
  LayoutGrid,
  LogOut,
  MessageSquarePlus,
  Plus,
  Settings,
  Trash2,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import type { WorkspaceSummaryDto } from '@jotion/shared';
import { apiPost, errorMessage, logout } from '@/lib/api-client';
import { useKbd } from '@/lib/keys';
import { toolHref } from '@/lib/tools';
import { LanguageSwitch } from '../language-switch';
import { PageIcon } from '../page/page-icon';
import { ThemeSwitch } from '../theme-switch';
import { Dialog, DialogContent } from '../ui/dialog';
import { Field } from '../ui/field';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from '../ui/menu';
import { useMe } from './providers';
import { OPEN_SHORTCUTS_EVENT } from './shortcuts-dialog';

export function WorkspaceAvatar({
  ws,
  size = 22,
}: {
  ws: WorkspaceSummaryDto | undefined;
  size?: number;
}) {
  if (ws?.icon) return <PageIcon icon={ws.icon} size={size - 2} />;
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[6px] bg-fg text-bg"
      style={{ width: size, height: size }}
    >
      <JotionMark className="size-[70%]" />
    </span>
  );
}

/** Anfangsbuchstabe des Namens (oder der E-Mail) für den runden Profil-Knopf */
function initial(name: string, email: string) {
  return (name.trim() || email).charAt(0).toUpperCase();
}

/**
 * Profil-Knopf oben in der Seitenleiste (wie in Notion): öffnet ein Menü mit Workspace-Wechsel,
 * Einstellungen, Papierkorb, Import, Feedback, Darstellung und Abmelden.
 */
export function AccountMenu({
  ws,
  onTrash,
  onImport,
  onFeedback,
}: {
  ws: string;
  onTrash: () => void;
  onImport: () => void;
  onFeedback: () => void;
}) {
  const t = useTranslations('sidebar');
  const me = useMe();
  const router = useRouter();
  const kbd = useKbd();
  const current = me.workspaces.find((w) => w.id === ws);
  // 1.2: Admins sehen wartende Konten und offenes Feedback am Profil-Knopf und bei Einstellungen
  const adminBadge = (me.pendingApprovals ?? 0) + (me.openFeedback ?? 0) || undefined;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const w = await apiPost<WorkspaceSummaryDto>('/workspaces', { name });
      setCreating(false);
      setName('');
      router.push(`/w/${w.id}`);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            className="jt-pill jt-pill-raised relative text-[15px] font-medium text-fg-muted"
            aria-label={t('account')}
            title={current?.name}
            data-testid="workspace-switcher"
          >
            {initial(me.user.name, me.user.email)}
            <span className="sr-only">{current?.name}</span>
            {!!adminBadge && (
              <span
                className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white ring-2 ring-bg-sidebar"
                data-testid="nav-settings-badge"
              >
                {adminBadge}
              </span>
            )}
          </button>
        </MenuTrigger>
        <MenuContent className="w-[280px] p-1.5" data-testid="account-menu">
          <div className="flex items-center gap-2.5 px-2 pb-2 pt-1.5">
            <WorkspaceAvatar ws={current} size={28} />
            <div className="min-w-0">
              <div className="truncate text-[14px] font-medium">{current?.name}</div>
              <div className="truncate text-[12px] text-fg-subtle">{me.user.email}</div>
            </div>
          </div>
          <MenuSub>
            <MenuSubTrigger icon={ArrowRightLeft} data-testid="nav-switch-workspace">
              {t('switchWorkspace')}
            </MenuSubTrigger>
            <MenuSubContent className="w-[240px]">
              {me.workspaces.map((w) => (
                <MenuItem key={w.id} onSelect={() => router.push(`/w/${w.id}`)}>
                  <span className="flex items-center gap-2">
                    <WorkspaceAvatar ws={w} size={20} />
                    <span className="truncate">{w.name}</span>
                    {w.id === ws && <Check className="ml-auto size-4" />}
                  </span>
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem icon={Plus} onSelect={() => setCreating(true)}>
                {t('newWorkspace')}
              </MenuItem>
            </MenuSubContent>
          </MenuSub>
          <MenuSeparator />
          <MenuItem
            icon={LayoutGrid}
            onSelect={() => router.push(toolHref(ws))}
            data-testid="nav-tools"
          >
            {t('tools')}
          </MenuItem>
          <MenuItem
            icon={Settings}
            onSelect={() =>
              router.push(adminBadge ? `/w/${ws}/settings/server` : `/w/${ws}/settings`)
            }
            data-testid="nav-settings"
          >
            <span className="flex w-full items-center">
              {t('settings')}
              {!!adminBadge && (
                <span className="ml-auto rounded-full bg-accent px-1.5 text-[11px] font-medium text-white">
                  {adminBadge}
                </span>
              )}
            </span>
          </MenuItem>
          <MenuItem icon={Users} onSelect={() => router.push(`/w/${ws}/settings/members`)}>
            {t('members')}
          </MenuItem>
          <MenuItem icon={Trash2} onSelect={onTrash} data-testid="nav-trash">
            {t('trash')}
          </MenuItem>
          <MenuItem icon={FileUp} onSelect={onImport} data-testid="nav-import">
            {t('import')}
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={MessageSquarePlus} onSelect={onFeedback} data-testid="nav-feedback">
            {t('feedback')}
          </MenuItem>
          <MenuItem
            icon={Keyboard}
            onSelect={() => window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT))}
            shortcut={kbd('Mod+/')}
          >
            {t('shortcuts')}
          </MenuItem>
          <MenuSeparator />
          <div className="space-y-1.5 px-1 py-1">
            <ThemeSwitch />
            <LanguageSwitch />
          </div>
          <MenuSeparator />
          <MenuItem icon={LogOut} onSelect={() => void logout()}>
            {t('logout')}
          </MenuItem>
        </MenuContent>
      </Menu>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent title={t('newWorkspace')} description={t('newWorkspaceHint')}>
          <form
            method="post"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
            className="space-y-4"
          >
            <Field
              label={t('workspaceName')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="h-8 rounded-md px-3 text-[14px] text-fg-muted hover:bg-hover"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className="h-8 rounded-md bg-accent px-3 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {t('create')}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
