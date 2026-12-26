import { SessionView } from '@/components/tools/training/session-view';

export default async function TrainingSessionPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <SessionView ws={(await params).workspaceId} />;
}
