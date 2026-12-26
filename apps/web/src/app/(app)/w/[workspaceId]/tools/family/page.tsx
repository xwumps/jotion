import { FamilyView } from '@/components/tools/family/family-view';

export default async function FamilyPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <FamilyView ws={(await params).workspaceId} />;
}
