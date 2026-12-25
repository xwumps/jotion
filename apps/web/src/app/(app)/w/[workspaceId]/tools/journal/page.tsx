import { JournalView } from '@/components/tools/journal-view';

export default async function JournalPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <JournalView ws={(await params).workspaceId} />;
}
