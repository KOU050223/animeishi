import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { seasonBestQueries } from "@mobile/lib/queries/seasonBests";
import type { SeasonBestResponse } from "@mobile/lib/queries/seasonBests";

export function useSeasonBest(
  season: string | null,
  options: { refetchOnMount?: "always" } = {},
) {
  const { isSignedIn } = useAuth();
  return useQuery({
    ...seasonBestQueries.detail.query({ season: season ?? "" }),
    enabled: !!isSignedIn && season !== null,
    ...options,
  });
}

export function useSaveSeasonBest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { season: string; annictWorkIds: number[] }) => {
      const res = await apiClient.me["season-bests"][":season"].$put(
        {
          param: { season: input.season },
          json: { annictWorkIds: input.annictWorkIds },
        },
        {
          fetch: apiFetch({
            errorMessage: "今期のマイベストの保存に失敗しました",
          }),
        },
      );
      return readOkJson(res);
    },
    onError: (_error, input) => {
      // 視聴状態が変わって選べなくなった作品があると拒否されるので、候補を取り直す
      void queryClient.invalidateQueries({
        queryKey: seasonBestQueries.detail.key(input.season),
      });
    },
    onSuccess: (data, input) => {
      queryClient.setQueryData(
        seasonBestQueries.detail.key(input.season),
        (prev: SeasonBestResponse | undefined) =>
          prev
            ? {
                ...prev,
                saved: {
                  annictWorkIds: input.annictWorkIds,
                  shareToken: data.shareToken,
                },
              }
            : prev,
      );
    },
  });
}
