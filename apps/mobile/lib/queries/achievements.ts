import { queryOptions } from "@tanstack/react-query";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

export const ACHIEVEMENTS_QUERY_KEY = ["achievements"] as const;

export const achievementQueries = {
  all: ACHIEVEMENTS_QUERY_KEY,
  key: (userId: string, season: string) =>
    [...ACHIEVEMENTS_QUERY_KEY, userId, season] as const,
  list: {
    query: (args: { userId: string | null; season: string }) =>
      queryOptions({
        queryKey: args.userId
          ? achievementQueries.key(args.userId, args.season)
          : achievementQueries.all,
        queryFn: async () => {
          const res = await apiClient.me.achievements.$get(
            {},
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "実績の取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
} as const;
