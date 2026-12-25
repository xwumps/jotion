import { BoardsView } from '@/components/boards/boards-view';

export default async function BoardsPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <BoardsView ws={(await params).workspaceId} />;
}
