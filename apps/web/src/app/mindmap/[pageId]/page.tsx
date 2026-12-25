import { redirect } from 'next/navigation';
import { AppProviders } from '@/components/app/providers';
import { MindmapView } from '@/components/page/mindmap-view';
import { getMe } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

/** Überschriften, Listen und Toggles einer Seite als Mindmap */
export default async function MindmapRoute({ params }: { params: Promise<{ pageId: string }> }) {
  const { pageId } = await params;
  const me = await getMe();
  if (!me) redirect(`/login?next=/mindmap/${pageId}`);
  return (
    <AppProviders me={me}>
      <MindmapView pageId={pageId} />
    </AppProviders>
  );
}
