import { notFound, redirect } from 'next/navigation';
import { currentWorkspace, getMe } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

/**
 * Feste Adressen für App-Verknüpfungen und "Teilen" auf dem Handy, unabhängig vom Workspace:
 * /go/today, /go/capture (mit title, text, url) und /go/new.
 */
export default async function GoPage({
  params,
  searchParams,
}: {
  params: Promise<{ target: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { target } = await params;
  if (!['today', 'capture', 'new'].includes(target)) notFound();
  const query = new URLSearchParams();
  const given = await searchParams;
  for (const key of ['title', 'text', 'url']) {
    const v = given[key];
    // Sehr lange Texte würden die Adresse sprengen
    if (typeof v === 'string' && v) query.set(key, v.slice(0, 4000));
  }
  const me = await getMe();
  if (!me) redirect(`/login?next=${encodeURIComponent(`/go/${target}?${query}`)}`);
  const ws = await currentWorkspace(me);
  if (!ws) redirect('/start');
  if (target === 'today') redirect(`/w/${ws}/tools/today`);
  query.set('go', target);
  redirect(`/w/${ws}?${query}`);
}
