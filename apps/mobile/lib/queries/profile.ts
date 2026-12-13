import { queryOptions } from "@tanstack/react-query";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

export const profileQueries = {
  all: ["profile"] as const,
  key: (userId: string) => [...profileQueries.all, userId] as const,
  me: {
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? profileQueries.key(args.userId)
          : profileQueries.all,
        queryFn: async () => {
          const res = await apiClient.me.profile.$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "プロフィールの取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },

  deletionSummary: {
    all: ["deletion-summary"] as const,
    query: (args: { userId: string | null | undefined }) =>
      queryOptions({
        queryKey: [...profileQueries.deletionSummary.all, args.userId],
        queryFn: async () => {
          const res = await apiClient.me["deletion-summary"].$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "削除対象データの取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
} as const;
