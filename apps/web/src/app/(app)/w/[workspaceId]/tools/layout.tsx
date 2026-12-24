import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { getMe } from '@/lib/server-api';

/** Werkzeuge gibt es nur für Mitglieder, nicht für Gäste über Freigabelinks */
export default async function ToolsLayout({ children }: { children: ReactNode }) {
  if ((await getMe())?.user.isGuest) notFound();
  return children;
}
