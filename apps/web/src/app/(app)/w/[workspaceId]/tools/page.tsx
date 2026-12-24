import { ToolsView } from '@/components/tools/tools-view';

export default async function ToolsPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <ToolsView ws={(await params).workspaceId} />;
}
