import { TrainingView } from '@/components/tools/training/training-view';

export default async function TrainingPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <TrainingView ws={(await params).workspaceId} />;
}
