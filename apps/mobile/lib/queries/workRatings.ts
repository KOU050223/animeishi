import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";

export type WorkRatingResponse = InferResponseType<
  (typeof apiClient.me)["work-ratings"][":annictWorkId"]["$get"],
  200
>;

export const workRatingQueries = {
  all: ["work-ratings"] as const,
  detail: {
    all: ["work-ratings"] as const,
    key: (userId: string, annictWorkId: number) =>
      [...workRatingQueries.detail.all, userId, annictWorkId] as const,
    query: (args: { userId: string | null; annictWorkId: number | null }) =>
      queryOptions({
        queryKey:
          args.userId && args.annictWorkId != null
            ? workRatingQueries.detail.key(args.userId, args.annictWorkId)
            : workRatingQueries.detail.all,
        queryFn: async () => {
          const res = await apiClient.me["work-ratings"][":annictWorkId"].$get(
            { param: { annictWorkId: String(args.annictWorkId ?? 0) } },
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "評価の取得に失敗しました",
              }),
            },
          );
          return res.json() as Promise<WorkRatingResponse>;
        },
      }),
  },
} as const;
