import { RecipesView } from '@/components/tools/recipes/recipes-view';

export default async function RecipesPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <RecipesView ws={(await params).workspaceId} />;
}
