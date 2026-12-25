import { redirect } from 'next/navigation';
import { AppProviders } from '@/components/app/providers';
import { PresentView } from '@/components/page/present-view';
import { getMe } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

/** Seite als Präsentation; mit ?notes=1 das Fenster für die vortragende Person */
export default async function PresentRoute({
  params,
  searchParams,
}: {
  params: Promise<{ pageId: string }>;
  searchParams: Promise<{ notes?: string }>;
}) {
  const [{ pageId }, { notes }] = await Promise.all([params, searchParams]);
  const me = await getMe();
  if (!me) redirect(`/login?next=/present/${pageId}`);
  return (
    <AppProviders me={me}>
      <PresentView pageId={pageId} notesWindow={notes === '1'} />
    </AppProviders>
  );
}
