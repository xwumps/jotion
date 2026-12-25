import { LearnView } from '@/components/tools/cards/learn-view';

export default async function LearnPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ deck?: string; all?: string }>;
}) {
  const { deck, all } = await searchParams;
  return <LearnView ws={(await params).workspaceId} deck={deck} practice={all === '1'} />;
}
