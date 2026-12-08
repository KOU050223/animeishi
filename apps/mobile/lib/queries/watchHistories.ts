import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";
import { ACHIEVEMENTS_QUERY_KEY } from "@/lib/queries/achievements";
import { WATCH_HISTORY_QUERY_KEY } from "@/features/watch-history/watchHistoryKey";
import { workQueries, type WorkDetailResponse } from "@/lib/queries/works";
import { invalidateCommonPoints } from "@/features/users/useCommonPoints";

export type WatchHistoriesResponse = InferResponseType<
  (typeof apiClient.me)["watch-histories"]["$get"],
  200
>;
export type WatchHistoryItem = WatchHistoriesResponse[number];
type WatchHistoryShareResponse = InferResponseType<
  (typeof apiClient.me)["watch-histories"]["share"]["$get"],
  200
>;

export const watchHistoryQueries = {
  all: WATCH_HISTORY_QUERY_KEY,
  key: (userId: string) => [...WATCH_HISTORY_QUERY_KEY, userId] as const,
  list: {
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? watchHistoryQueries.key(args.userId)
          : watchHistoryQueries.all,
        queryFn: async ({ client }) => {
          const res = await apiClient.me["watch-histories"].$get(
            {},
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "視聴履歴の取得に失敗しました",
              }),
            },
          );
          const items = (await res.json()) as WatchHistoriesResponse;
          void client.invalidateQueries({
            queryKey: ACHIEVEMENTS_QUERY_KEY,
          });
          invalidateCommonPoints(client);
          const syncedState = new Map(
            items.map((item) => [item.annictWorkId, item.state]),
          );
          for (const [key, detail] of client.getQueriesData<WorkDetailResponse>(
            {
              queryKey: workQueries.detail.all,
            },
          )) {
            if (!detail?.work || key[2] !== args.userId) continue;
            if (
              (syncedState.get(detail.work.annictWorkId) ?? null) ===
              detail.work.state
            )
              continue;
            void client.invalidateQueries({ queryKey: key, exact: true });
          }
          return items;
        },
      }),
  },

  share: {
    all: ["watch-history-share"] as const,
    key: (userId: string) =>
      [...watchHistoryQueries.share.all, userId] as const,
    status: {
      query: (args: { userId: string | null }) =>
        queryOptions({
          queryKey: args.userId
            ? watchHistoryQueries.share.key(args.userId)
            : watchHistoryQueries.share.all,
          queryFn: async () => {
            const res = await apiClient.me["watch-histories"].share.$get(
              {},
              {
                fetch: apiFetch({
                  errorMessage: "共有リンクの取得に失敗しました",
                }),
              },
            );
            return res.json() as Promise<WatchHistoryShareResponse>;
          },
        }),
    },
  },
} as const;
