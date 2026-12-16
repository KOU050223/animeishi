import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { useAnnictConnection } from "@mobile/features/annict";
import {
  watchHistoryQueries,
  type SeasonWatchingProgressItem,
} from "@mobile/lib/queries/watchHistories";

export type { SeasonWatchingProgressItem };

export const SEASON_WATCHING_PROGRESS_QUERY_KEY =
  watchHistoryQueries.progress.all;

export function useSeasonWatchingProgress(season: string, enabled = true) {
  const { isSignedIn, userId } = useAuth();
  const { isConnected } = useAnnictConnection();

  const query = useQuery({
    ...watchHistoryQueries.progress.query({
      userId: userId ?? null,
      season,
    }),
    enabled: !!isSignedIn && !!userId && isConnected && enabled,
  });

  const byWorkId = useMemo(() => {
    const map = new Map<number, SeasonWatchingProgressItem>();
    for (const item of query.data?.items ?? []) {
      map.set(item.annictWorkId, item);
    }
    return map;
  }, [query.data]);

  return { ...query, byWorkId };
}
