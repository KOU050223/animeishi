import { buildMeishiAnimeContext } from "./animeContext";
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

  return {
    profile,
    ...buildMeishiAnimeContext({ favorites, watchHistory }),
    achievements: achievements?.achievements,
  };
}
