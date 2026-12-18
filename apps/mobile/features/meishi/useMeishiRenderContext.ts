import { buildMeishiAnimeContext } from "./animeContext";
import { toMeishiAnalysis } from "./analysisBadge";
import { useAnalysis } from "@mobile/features/analysis/useAnalysis";
import type { MeishiRenderContext } from "./types";
import { useAchievements } from "@mobile/features/achievements/useAchievements";
import { useFavoriteIdsQuery } from "@mobile/features/favorites/useFavorites";
import { useWatchHistoryIndex } from "@mobile/features/watch-history/useWatchHistory";
import { buildWorkImageUrl } from "@mobile/lib/workImageUrl";

export function useMeishiRenderContext(
  profile: MeishiRenderContext["profile"],
): MeishiRenderContext {
  const { data: favorites } = useFavoriteIdsQuery();
  const { data: watchHistory } = useWatchHistoryIndex();
  const { data: achievements } = useAchievements();
  const { data: analysis } = useAnalysis();

  return {
    profile,
    ...buildMeishiAnimeContext({
      favorites: favorites?.annictWorkIds.map((id) => ({
        hostedImageUrl: buildWorkImageUrl(id),
      })),
      watchHistory: watchHistory?.items.map((item) => ({
        hostedImageUrl: buildWorkImageUrl(item.annictWorkId),
        state: item.state,
      })),
    }),
    achievements: achievements?.achievements,
    analysis: toMeishiAnalysis(analysis?.analysis),
  };
}
