import { GradesView } from '@/components/tools/grades/grades-view';

export default async function GradesPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <GradesView ws={(await params).workspaceId} />;
}
