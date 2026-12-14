import { buildMeishiAnimeContext } from "./animeContext";
import { toMeishiAnalysis } from "./analysisBadge";
import { useAnalysis } from "@mobile/features/analysis/useAnalysis";
import type { MeishiRenderContext } from "./types";
import { useAchievements } from "@mobile/features/achievements/useAchievements";
import { useFavorites } from "@mobile/features/favorites/useFavorites";
import { useWatchHistory } from "@mobile/features/watch-history/useWatchHistory";

export function useMeishiRenderContext(
  profile: MeishiRenderContext["profile"],
): MeishiRenderContext {
  const { data: favorites } = useFavorites();
  const { data: watchHistory } = useWatchHistory();
  const { data: achievements } = useAchievements();
  const { data: analysis } = useAnalysis();

  return {
    profile,
    ...buildMeishiAnimeContext({ favorites, watchHistory }),
    achievements: achievements?.achievements,
    analysis: toMeishiAnalysis(analysis?.analysis),
  };
}
