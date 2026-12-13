import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

type BlocksResponse = InferResponseType<
  (typeof apiClient.me.blocks)["$get"],
  200
>;
export type BlockedUserItem = BlocksResponse[number];

export const blockQueries = {
  all: ["blocks"] as const,
  key: (userId: string) => [...blockQueries.all, userId] as const,
  list: {
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? blockQueries.key(args.userId)
          : blockQueries.all,
        queryFn: async () => {
          const res = await apiClient.me.blocks.$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "ブロック一覧の取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
} as const;
