import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import type {
  SharedWatchHistoryJson,
  SharedWatchHistorySort,
} from "@animeishi/shared";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { ApiRequestError } from "@mobile/lib/apiError";
import { ACHIEVEMENTS_QUERY_KEY } from "@mobile/lib/queries/achievements";
import { WATCH_HISTORY_QUERY_KEY } from "@mobile/features/watch-history/watchHistoryKey";
import {
  workQueries,
  type WorkDetailResponse,
} from "@mobile/lib/queries/works";
import { invalidateCommonPoints } from "@mobile/features/users/useCommonPoints";

export type WatchHistoriesResponse = InferResponseType<
  (typeof apiClient.me)["watch-histories"]["$get"],
  200
>;
export type WatchHistoryItem = WatchHistoriesResponse[number];

type SeasonWatchingProgressResponse = InferResponseType<
  (typeof apiClient.me)["watch-histories"]["progress"]["$get"],
  200
>;
export type SeasonWatchingProgressItem =
  SeasonWatchingProgressResponse["items"][number];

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
          const items = await readOkJson(res);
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

  progress: {
    all: ["watch-history-progress"] as const,
    key: (userId: string, season: string) =>
      [...watchHistoryQueries.progress.all, userId, season] as const,
    query: (args: { userId: string | null; season: string }) =>
      queryOptions({
        queryKey: args.userId
          ? watchHistoryQueries.progress.key(args.userId, args.season)
          : watchHistoryQueries.progress.all,
        queryFn: async () => {
          const res = await apiClient.me["watch-histories"].progress.$get(
            { query: { season: args.season } },
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "視聴進捗の取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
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
            return readOkJson(res);
          },
        }),
    },
  },
} as const;

/** 共有リンク（/share/watch-history/:token）で見る他人の視聴履歴。 */
export const sharedWatchHistoryQueries = {
  key: (token: string, sort: SharedWatchHistorySort) =>
    ["shared-watch-history", token, sort] as const,
  query: (args: { token: string; sort: SharedWatchHistorySort }) =>
    queryOptions({
      queryKey: sharedWatchHistoryQueries.key(args.token, args.sort),
      queryFn: async (): Promise<SharedWatchHistoryJson> => {
        const res = await apiClient.share["watch-history"][":token"].$get(
          { param: { token: args.token }, query: { sort: args.sort } },
          {
            fetch: apiFetch({
              allowGuest: true,
              errorMessage: "共有された視聴履歴の取得に失敗しました",
            }),
            // 既定は Markdown を返すルートなので JSON を明示する
            headers: { Accept: "application/json" },
          },
        );
        const body: unknown = await res.json();
        if (typeof body !== "object" || body === null || !("items" in body)) {
          throw new ApiRequestError(res.status, "unexpected_response");
        }
        return body as SharedWatchHistoryJson;
      },
    }),
} as const;
