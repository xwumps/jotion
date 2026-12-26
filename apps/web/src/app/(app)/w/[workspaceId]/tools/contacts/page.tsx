import { ContactsView } from '@/components/tools/contacts/contacts-view';

export default async function ContactsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return <ContactsView ws={(await params).workspaceId} />;
}
