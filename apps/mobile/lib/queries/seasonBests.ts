import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

export type SeasonBestResponse = InferResponseType<
  (typeof apiClient)["me"]["season-bests"][":season"]["$get"],
  200
>;
export type SeasonBestWork = SeasonBestResponse["works"][number];

export const seasonBestQueries = {
  all: ["season-best"] as const,
  detail: {
    key: (season: string) => [...seasonBestQueries.all, season] as const,
    query: (args: { season: string }) =>
      queryOptions({
        queryKey: seasonBestQueries.detail.key(args.season),
        queryFn: async () => {
          const res = await apiClient.me["season-bests"][":season"].$get(
            { param: { season: args.season } },
            {
              fetch: apiFetch({
                errorMessage: "今期のマイベストの取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
};
