import { SmartHomeView } from '@/components/tools/smart-home/smart-home-view';

export default async function SmartHomePage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <SmartHomeView ws={(await params).workspaceId} />;
}
