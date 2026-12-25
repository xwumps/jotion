import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppProviders } from '@/components/app/providers';
import { MobileBar } from '@/components/app/mobile-bar';
import { RememberWorkspace } from '@/components/app/remember-workspace';
import { Sidebar, SidebarReopen } from '@/components/app/sidebar';
import { GuestSidebar } from '@/components/app/guest-sidebar';
import { TabBar } from '@/components/app/tab-bar';
import { getMe } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const me = await getMe();
  if (!me) redirect(`/login?next=/w/${workspaceId}`);
  if (!me.workspaces.some((w) => w.id === workspaceId)) notFound();
  // 1.3.8: Gäste über Freigabelinks sehen nur die geteilten Seiten
  const guest = !!me.user.isGuest;

  return (
    <AppProviders me={me}>
      <RememberWorkspace ws={workspaceId} />
      {/* 1.2: Abstände für Notch und Home-Leiste, wenn Jotion als App vom Home-Bildschirm läuft */}
      <div className="flex h-dvh pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]">
        {guest ? <GuestSidebar ws={workspaceId} /> : <Sidebar ws={workspaceId} />}
        <SidebarReopen />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileBar ws={workspaceId} />
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
            {children}
          </main>
          {!guest && <TabBar ws={workspaceId} />}
        </div>
      </div>
    </AppProviders>
  );
}
