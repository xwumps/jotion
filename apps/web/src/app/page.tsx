import { redirect } from 'next/navigation';
import { currentWorkspace, getMe, getSetupStatus } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

/** Einstieg: Ersteinrichtung, Login oder zuletzt genutzter Workspace. */
export default async function RootPage() {
  const status = await getSetupStatus();
  if (status?.setupRequired) redirect('/setup');
  const me = await getMe();
  if (!me) redirect('/login');
  const ws = await currentWorkspace(me);
  redirect(ws ? `/w/${ws}` : '/start');
}
