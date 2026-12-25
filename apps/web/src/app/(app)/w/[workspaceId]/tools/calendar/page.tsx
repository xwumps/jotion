import { CalendarView } from '@/components/tools/calendar/calendar-view';

export default async function CalendarPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <CalendarView ws={(await params).workspaceId} />;
}
