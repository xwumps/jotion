import { PlanView } from '@/components/tools/recipes/plan-view';

export default async function MealPlanPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <PlanView ws={(await params).workspaceId} />;
}
