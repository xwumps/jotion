import { GraphView } from '@/components/tools/graph-view';

export default async function GraphPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { page } = await searchParams;
  const pageId = typeof page === 'string' ? page : undefined;
  // key: andere Seite im Mittelpunkt, neuer Aufbau
  return <GraphView key={pageId} ws={(await params).workspaceId} pageId={pageId} />;
}
