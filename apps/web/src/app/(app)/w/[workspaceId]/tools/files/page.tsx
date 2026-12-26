import { FilesView } from '@/components/tools/files/files-view';

export default async function FilesPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <FilesView ws={(await params).workspaceId} />;
}
