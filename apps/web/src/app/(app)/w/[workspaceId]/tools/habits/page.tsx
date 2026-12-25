import { HabitsView } from '@/components/tools/habits-view';

export default async function HabitsPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <HabitsView ws={(await params).workspaceId} />;
}
