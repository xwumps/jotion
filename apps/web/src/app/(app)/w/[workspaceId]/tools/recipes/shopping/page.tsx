import { ShoppingView } from '@/components/tools/recipes/shopping-view';

export default async function ShoppingPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <ShoppingView ws={(await params).workspaceId} />;
}
