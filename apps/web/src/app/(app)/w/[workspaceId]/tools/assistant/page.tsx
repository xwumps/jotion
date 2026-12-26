import { AssistantView } from '@/components/assistant/assistant-view';

export default async function AssistantPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <AssistantView ws={(await params).workspaceId} />;
}
