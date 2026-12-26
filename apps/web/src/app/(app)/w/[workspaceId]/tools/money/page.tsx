import { MoneyView } from '@/components/tools/money/money-view';

export default async function MoneyPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <MoneyView ws={(await params).workspaceId} />;
}
