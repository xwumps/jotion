import { HomeView } from '@/components/app/home-view';
import { SystemStatus } from '@/components/system-status';
import { fetchSystemHealth } from '@/lib/api';
import { pageHref } from '@/lib/format';
import { getGuestRoots, getMe } from '@/lib/server-api';
import { notFound, redirect } from 'next/navigation';

export default async function WorkspaceHome({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const me = await getMe();
  if (me?.user.isGuest) {
    // 1.3.9: Gäste haben keine Startseite, sondern landen auf der ersten geteilten Seite
    const first = (await getGuestRoots(workspaceId))[0];
    if (!first) notFound();
    redirect(pageHref(workspaceId, first.pageId));
  }
  const report = await fetchSystemHealth();
  return <HomeView ws={workspaceId} status={<SystemStatus report={report} />} />;
}
