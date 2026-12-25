import { TodayView } from '@/components/tools/today/today-view';

export default async function TodayPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <TodayView ws={(await params).workspaceId} />;
}
