import { TasksView } from '@/components/tools/tasks/tasks-view';

export default async function TasksPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <TasksView ws={(await params).workspaceId} />;
}
