import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";

type ProfileResponse = InferResponseType<
  (typeof apiClient.me.profile)["$get"],
  200
>;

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
          return res.json() as Promise<ProfileResponse>;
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
          return res.json() as Promise<DeletionSummaryResponse>;
        },
      }),
  },
} as const;

type DeletionSummaryResponse = InferResponseType<
  (typeof apiClient.me)["deletion-summary"]["$get"],
  200
>;
