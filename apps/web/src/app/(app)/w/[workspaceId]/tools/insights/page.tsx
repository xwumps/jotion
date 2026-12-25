import { InsightsView } from '@/components/tools/insights/insights-view';

export default async function InsightsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <InsightsView ws={(await params).workspaceId} />;
}
