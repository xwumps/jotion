'use client';

import type { GuestRootDto, PageTreeNodeDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, LogOut, Pencil, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { setMobileNav, useMobileNav } from '@/lib/mobile-nav-store';
import { useSidebarCollapsed } from '@/lib/sidebar-store';
import { PageIcon } from '../page/page-icon';
import { useMe } from './providers';

/**
 * 1.3.8: Seitenleiste für Gäste, die über einen Freigabelink gekommen sind. Zeigt nur die
 * geteilten Seiten samt Unterseiten, den eigenen Namen und "Gastzugang beenden".
 */
export function GuestSidebar({ ws }: { ws: string }) {
  const t = useTranslations('guest');
  const me = useMe();
  const pathname = usePathname();
  const router = useRouter();
  const collapsed = useSidebarCollapsed();
  const mobileOpen = useMobileNav();
  useEffect(() => setMobileNav(false), [pathname]);
  const roots = useQuery({
    queryKey: ['guestRoots', ws],
    queryFn: () => apiGet<GuestRootDto[]>(`/share/guest/workspaces/${ws}/roots`),
  });
  const [name, setName] = useState(me.user.name);
  const rename = async () => {
    const next = window.prompt(t('namePrompt'), name)?.trim();
    if (!next || next === name) return;
    try {
      const res = await apiPatch<{ name: string }>('/share/guest/me', { name: next });
      setName(res.name);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const leave = async () => {
    if (!window.confirm(t('leaveConfirm'))) return;
    await apiPost('/share/guest/leave').catch(() => undefined);
    router.replace('/login');
    router.refresh();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="jt-overlay fixed inset-0 z-30 md:hidden"
          onClick={() => setMobileNav(false)}
          aria-hidden
        />
      )}
      <aside
        aria-label="Sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex h-full w-[min(85vw,300px)] shrink-0 flex-col pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)] md:p-0 border-r border-border bg-bg-sidebar transition-transform md:static md:z-auto md:w-[264px] md:translate-x-0 print:hidden',
          mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full',
          collapsed && 'md:hidden',
        )}
        data-testid="guest-sidebar"
      >
        <div className="px-4 pb-2 pt-4">
          <p className="text-[12px] font-medium uppercase tracking-wide text-fg-subtle">
            {t('sharedWithYou')}
          </p>
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2 pb-2">
          {roots.data?.map((r) => (
            <GuestNode
              key={r.pageId}
              ws={ws}
              node={{ id: r.pageId, title: r.title, icon: r.icon, hasChildren: true }}
              depth={0}
            />
          ))}
          {roots.data?.length === 0 && (
            <p className="px-2 text-[13px] text-fg-muted">{t('nothingShared')}</p>
          )}
        </nav>
        <div className="flex flex-col gap-1 border-t border-border px-2 py-2">
          <div className="flex items-center gap-2 px-2 py-1 text-[14px]">
            <UserRound className="size-4 shrink-0 text-fg-muted" />
            <span className="min-w-0 flex-1 truncate" data-testid="guest-name">
              {name}
            </span>
            <span className="rounded bg-hover px-1.5 text-[11px] text-fg-muted">{t('badge')}</span>
            <button
              type="button"
              onClick={() => void rename()}
              className="rounded p-1 text-fg-muted hover:bg-hover"
              aria-label={t('rename')}
              title={t('rename')}
              data-testid="guest-rename"
            >
              <Pencil className="size-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => void leave()}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[14px] text-fg-muted hover:bg-hover"
            data-testid="guest-leave"
          >
            <LogOut className="size-4" />
            {t('leave')}
          </button>
          <Link
            href="/login"
            className="px-2 py-1 text-[12px] text-fg-subtle hover:text-fg"
            data-testid="guest-login"
          >
            {t('haveAccount')}
          </Link>
        </div>
      </aside>
    </>
  );
}

type GuestNodeData = Pick<PageTreeNodeDto, 'id' | 'title' | 'icon' | 'hasChildren'>;

function GuestNode({ ws, node, depth }: { ws: string; node: GuestNodeData; depth: number }) {
  const tc = useTranslations('common');
  const t = useTranslations('guest');
  const pathname = usePathname();
  const href = pageHref(ws, node.id);
  const [open, setOpen] = useState(false);
  const children = useQuery({
    queryKey: ['guestChildren', node.id],
    queryFn: () => apiGet<PageTreeNodeDto[]>(`/pages/${node.id}/children`),
    enabled: open && node.hasChildren,
  });
  const active = pathname === href;
  return (
    <>
      <div
        className={cn(
          'group flex h-8 items-center gap-1 rounded-md pr-2 text-[14px] hover:bg-hover',
          active ? 'bg-hover font-medium text-fg' : 'text-fg-muted',
        )}
        style={{ paddingLeft: 4 + depth * 14 }}
        data-testid="guest-node"
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded hover:bg-pressed',
            !node.hasChildren && 'invisible',
          )}
          aria-label={t('expand')}
          aria-expanded={open}
        >
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
        </button>
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-2">
          <PageIcon icon={node.icon} size={16} />
          <span className="truncate">{node.title || tc('untitled')}</span>
        </Link>
      </div>
      {open &&
        children.data?.map((c) => <GuestNode key={c.id} ws={ws} node={c} depth={depth + 1} />)}
    </>
  );
}
