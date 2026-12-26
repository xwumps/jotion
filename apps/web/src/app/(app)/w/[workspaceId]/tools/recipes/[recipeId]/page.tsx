import { RecipeView } from '@/components/tools/recipes/recipe-view';

export default async function RecipePage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string; recipeId: string }>;
  searchParams: Promise<{ servings?: string }>;
}) {
  const { workspaceId, recipeId } = await params;
  // Vom Wochenplan aus: gleich mit den geplanten Portionen
  const servings = Math.round(Number((await searchParams).servings));
  return (
    <RecipeView
      ws={workspaceId}
      id={recipeId}
      servings={servings >= 1 && servings <= 200 ? servings : undefined}
    />
  );
}
