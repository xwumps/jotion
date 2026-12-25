import { AiView } from '@/components/tools/ai-view';

export default async function AiPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <AiView ws={(await params).workspaceId} />;
}
