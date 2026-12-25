import { CardsView } from '@/components/tools/cards/cards-view';

export default async function CardsPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <CardsView ws={(await params).workspaceId} />;
}
