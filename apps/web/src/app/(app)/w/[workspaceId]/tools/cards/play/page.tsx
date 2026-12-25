import { PlayView } from '@/components/tools/cards/play-view';
import { GAME_MODES, type GameMode } from '@/lib/card-games';

export default async function PlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ deck?: string; mode?: string }>;
}) {
  const { deck, mode } = await searchParams;
  const known = GAME_MODES.includes(mode as GameMode) ? (mode as GameMode) : 'quiz';
  return <PlayView ws={(await params).workspaceId} deck={deck} mode={known} />;
}
