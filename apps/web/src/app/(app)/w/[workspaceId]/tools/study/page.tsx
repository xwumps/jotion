import { StudyView } from '@/components/tools/study/study-view';

export default async function StudyPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <StudyView ws={(await params).workspaceId} />;
}
