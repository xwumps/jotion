import { FocusView } from '@/components/tools/focus-view';

export default async function FocusPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <FocusView ws={(await params).workspaceId} />;
}
