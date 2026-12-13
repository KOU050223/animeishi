import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { currentSeason } from "@mobile/components/anime-list/animeListUtils";
import {
  ACHIEVEMENTS_QUERY_KEY,
  achievementQueries,
} from "@mobile/lib/queries/achievements";

export { ACHIEVEMENTS_QUERY_KEY };
export const achievementsQueryKey = (userId: string, season: string) =>
  achievementQueries.key(userId, season);

export function currentAchievementSeason(now: Date = new Date()): string {
  const { year, key } = currentSeason(now);
  return `${year}-${key}`;
}

export function useAchievements() {
  const { isSignedIn, userId } = useAuth();
  const season = currentAchievementSeason();

  return useQuery({
    ...achievementQueries.list.query({ userId: userId ?? null, season }),
    enabled: !!isSignedIn && !!userId,
  });
}
