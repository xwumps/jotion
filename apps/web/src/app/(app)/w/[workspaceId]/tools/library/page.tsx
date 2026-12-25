import { LibraryView } from '@/components/tools/library/library-view';

export default async function LibraryPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <LibraryView ws={(await params).workspaceId} />;
}
