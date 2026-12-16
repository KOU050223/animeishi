import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { workQueries } from "@mobile/lib/queries/works";
import type { WorkEpisodesResponse } from "@mobile/lib/queries/works";
import { ACHIEVEMENTS_QUERY_KEY } from "@mobile/features/achievements/useAchievements";
import { useAnnictConnection } from "@mobile/features/annict";
import { PROFILE_QUERY_KEY } from "@mobile/features/me/useProfile";
import { publicProfileKeys } from "@mobile/features/user/publicProfile";
import { watchHistoryQueries } from "@mobile/lib/queries/watchHistories";

export type { WorkEpisode } from "@mobile/lib/queries/works";

export const WORK_EPISODES_QUERY_KEY = workQueries.episodes.all;

export function useWorkEpisodes(annictWorkId: number | null) {
  const { isSignedIn, userId } = useAuth();
  const { isConnected } = useAnnictConnection();

  return useQuery({
    ...workQueries.episodes.query({
      userId: userId ?? null,
      annictWorkId: annictWorkId ?? 0,
    }),
    enabled: !!isSignedIn && !!userId && isConnected && annictWorkId != null,
  });
}

const EPISODE_RECORD_WRITE_SCOPE = "episode-record-write";

export interface EpisodeRecordError extends Error {
  rolledBack?: boolean;
}

type EpisodeMutationContext = {
  previousWatched: boolean | undefined;
};

function optimisticWatchedHandlers(
  queryClient: ReturnType<typeof useQueryClient>,
  queryKey: readonly unknown[],
  nextWatched: boolean,
  userId: string | null | undefined,
) {
  return {
    onMutate: async (
      annictEpisodeId: number,
    ): Promise<EpisodeMutationContext> => {
      await queryClient.cancelQueries({ queryKey });
      const previousWatched = queryClient
        .getQueryData<WorkEpisodesResponse>(queryKey)
        ?.episodes.find((e) => e.annictEpisodeId === annictEpisodeId)?.watched;
      queryClient.setQueryData<WorkEpisodesResponse>(queryKey, (old) =>
        old
          ? {
              ...old,
              episodes: old.episodes.map((e) =>
                e.annictEpisodeId === annictEpisodeId
                  ? { ...e, watched: nextWatched }
                  : e,
              ),
            }
          : old,
      );
      return { previousWatched };
    },
    onError: (
      error: Error,
      annictEpisodeId: number,
      context: EpisodeMutationContext | undefined,
    ) => {
      const previousWatched = context?.previousWatched;
      if (previousWatched === undefined) return;
      const stillMine =
        queryClient
          .getQueryData<WorkEpisodesResponse>(queryKey)
          ?.episodes.find((e) => e.annictEpisodeId === annictEpisodeId)
          ?.watched === nextWatched;
      if (stillMine) {
        queryClient.setQueryData<WorkEpisodesResponse>(queryKey, (old) =>
          old
            ? {
                ...old,
                episodes: old.episodes.map((e) =>
                  e.annictEpisodeId === annictEpisodeId
                    ? { ...e, watched: previousWatched }
                    : e,
                ),
              }
            : old,
        );
      }
      (error as EpisodeRecordError).rolledBack = stillMine;
    },
    onSettled: () => {
      const pendingWrites = queryClient.isMutating({
        predicate: (mutation) =>
          mutation.options.scope?.id === EPISODE_RECORD_WRITE_SCOPE,
      });
      if (pendingWrites <= 1) {
        void queryClient.invalidateQueries({ queryKey });
        void queryClient.invalidateQueries({
          queryKey: ACHIEVEMENTS_QUERY_KEY,
        });
        void queryClient.invalidateQueries({
          queryKey: watchHistoryQueries.progress.all,
        });
        void queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY });
        if (userId) {
          void queryClient.invalidateQueries({
            queryKey: publicProfileKeys.user(userId),
          });
        }
      }
    },
  };
}

export function useRecordEpisode(annictWorkId: number | null) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const queryKey =
    userId && annictWorkId != null
      ? workQueries.episodes.key(userId, annictWorkId)
      : workQueries.episodes.all;

  return useMutation({
    scope: { id: EPISODE_RECORD_WRITE_SCOPE },
    mutationFn: async (annictEpisodeId: number) => {
      const res = await apiClient.me["episode-records"][
        ":annictEpisodeId"
      ].$put(
        { param: { annictEpisodeId: String(annictEpisodeId) } },
        {
          fetch: apiFetch({
            annict: true,
            errorMessage: "話の記録に失敗しました",
          }),
        },
      );
      return res.json();
    },
    ...optimisticWatchedHandlers(queryClient, queryKey, true, userId),
  });
}

export function useUnrecordEpisode(annictWorkId: number | null) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const queryKey =
    userId && annictWorkId != null
      ? workQueries.episodes.key(userId, annictWorkId)
      : workQueries.episodes.all;

  return useMutation({
    scope: { id: EPISODE_RECORD_WRITE_SCOPE },
    mutationFn: async (annictEpisodeId: number) => {
      const res = await apiClient.me["episode-records"][
        ":annictEpisodeId"
      ].$delete(
        { param: { annictEpisodeId: String(annictEpisodeId) } },
        {
          fetch: apiFetch({
            annict: true,
            errorMessage: "話の記録解除に失敗しました",
          }),
        },
      );
      const ct = res.headers.get("content-type") ?? "";
      return ct.includes("application/json") ? res.json() : null;
    },
    ...optimisticWatchedHandlers(queryClient, queryKey, false, userId),
  });
}
