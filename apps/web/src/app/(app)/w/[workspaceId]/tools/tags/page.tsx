import { TagsView } from '@/components/tools/tags-view';

export default async function TagsPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ tag?: string | string[] }>;
}) {
  const { tag } = await searchParams;
  return (
    <TagsView
      ws={(await params).workspaceId}
      tag={typeof tag === 'string' ? tag.replace(/^#/, '') : undefined}
    />
  );
}
