import type { TagDto } from '@jotion/shared';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from './api-client';

export const useTags = (ws: string, enabled = true) =>
  useQuery({
    queryKey: ['tags', ws],
    queryFn: () => apiGet<TagDto[]>(`/workspaces/${ws}/tags`),
    enabled,
    staleTime: 0,
  });

/** Tags zur Eingabe (mit oder ohne Raute): Anfang vor Mitte, dann die häufigsten */
export function matchTags(tags: TagDto[], query: string, max = 50): TagDto[] {
  const q = query.replace(/^#/, '').trim().toLowerCase();
  const rank = (t: TagDto) => (t.tag === q ? 0 : t.tag.startsWith(q) ? 1 : 2);
  return tags
    .filter((t) => t.tag.includes(q))
    .sort((a, b) => rank(a) - rank(b) || b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, max);
}
