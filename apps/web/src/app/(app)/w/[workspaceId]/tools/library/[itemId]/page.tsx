import { ItemView } from '@/components/tools/library/item-view';

export default async function LibraryItemPage({
  params,
}: {
  params: Promise<{ workspaceId: string; itemId: string }>;
}) {
  const { workspaceId, itemId } = await params;
  return <ItemView ws={workspaceId} id={itemId} />;
}
