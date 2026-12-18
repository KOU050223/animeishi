import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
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
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";
import type {
  WatchHistoryDecade,
  WatchHistorySortKey,
} from "@mobile/features/watch-history/watchHistorySortFilter";

export type WatchHistoryIndexResponse = InferResponseType<
  (typeof apiClient.me)["watch-histories"]["index"]["$get"],
  200
>;
export type WatchHistoryIndexItem = WatchHistoryIndexResponse["items"][number];

export type WatchHistoryPageResponse = InferResponseType<
  (typeof apiClient.me)["watch-histories"]["items"]["$get"],
  200
>;
export type WatchHistoryItem = WatchHistoryPageResponse["items"][number];

export type WatchHistorySummaryResponse = InferResponseType<
  (typeof apiClient.me)["watch-histories"]["summary"]["$get"],
  200
>;

type SeasonWatchingProgressResponse = InferResponseType<
  (typeof apiClient.me)["watch-histories"]["progress"]["$get"],
  200
>;
export type SeasonWatchingProgressItem =
  SeasonWatchingProgressResponse["items"][number];

export type WatchHistoryPagesParams = {
  sort?: WatchHistorySortKey | undefined;
  states?: readonly WatchState[] | undefined;
  decade?: WatchHistoryDecade | null | undefined;
  season?: string | undefined;
  q?: string | undefined;
  limit?: number | undefined;
};

type NormalizedWatchHistoryPagesParams = {
  sort: WatchHistorySortKey;
  states: string;
  decade: string;
  season: string;
  q: string;
  limit: number;
};

const DEFAULT_PAGE_LIMIT = 30;

function normalizePagesParams(
  params: WatchHistoryPagesParams,
): NormalizedWatchHistoryPagesParams {
  const states = params.states
    ? [...new Set(params.states)].toSorted().join(",")
    : "";
  return {
    sort: params.sort ?? "updatedAt",
    states,
    decade: params.decade == null ? "" : String(params.decade),
    season: params.season?.trim() ?? "",
    q: params.q?.trim() ?? "",
    limit: params.limit ?? DEFAULT_PAGE_LIMIT,
  };
}

function isSameWatchHistoryIndex(
  prev: WatchHistoryIndexResponse | undefined,
  next: WatchHistoryIndexResponse,
): boolean {
  if (!prev) return false;
  if (prev.items.length !== next.items.length) return false;
  for (let i = 0; i < prev.items.length; i++) {
    if (
      prev.items[i]?.annictWorkId !== next.items[i]?.annictWorkId ||
      prev.items[i]?.state !== next.items[i]?.state
    ) {
      return false;
    }
  }
  return true;
}

export const watchHistoryQueries = {
  all: WATCH_HISTORY_QUERY_KEY,

  index: {
    all: [...WATCH_HISTORY_QUERY_KEY, "index"] as const,
    key: (userId: string) =>
      [...WATCH_HISTORY_QUERY_KEY, "index", userId] as const,
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? watchHistoryQueries.index.key(args.userId)
          : watchHistoryQueries.index.all,
        queryFn: async ({ client }) => {
          const indexKey = args.userId
            ? watchHistoryQueries.index.key(args.userId)
            : watchHistoryQueries.index.all;
          const prev = client.getQueryData<WatchHistoryIndexResponse>(indexKey);
          const res = await apiClient.me["watch-histories"].index.$get(
            {},
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "視聴履歴の取得に失敗しました",
              }),
            },
          );
          const data = await readOkJson(res);
          void client.invalidateQueries({
            queryKey: ACHIEVEMENTS_QUERY_KEY,
          });
          invalidateCommonPoints(client);
          const syncedState = new Map(
            data.items.map((item) => [item.annictWorkId, item.state]),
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
          if (!isSameWatchHistoryIndex(prev, data)) {
            void client.invalidateQueries({
              queryKey: args.userId
                ? watchHistoryQueries.pages.userAll(args.userId)
                : watchHistoryQueries.pages.all,
            });
            void client.invalidateQueries({
              queryKey: args.userId
                ? watchHistoryQueries.summary.userAll(args.userId)
                : watchHistoryQueries.summary.all,
            });
          }
          return data;
        },
      }),
  },

  pages: {
    all: [...WATCH_HISTORY_QUERY_KEY, "pages"] as const,
    userAll: (userId: string) =>
      [...WATCH_HISTORY_QUERY_KEY, "pages", userId] as const,
    key: (userId: string, params: WatchHistoryPagesParams) =>
      [
        ...WATCH_HISTORY_QUERY_KEY,
        "pages",
        userId,
        normalizePagesParams(params),
      ] as const,
    query: (args: { userId: string | null } & WatchHistoryPagesParams) => {
      const normalized = normalizePagesParams(args);
      return infiniteQueryOptions({
        queryKey: args.userId
          ? watchHistoryQueries.pages.key(args.userId, args)
          : ([...watchHistoryQueries.pages.all, normalized] as const),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }) => {
          const res = await apiClient.me["watch-histories"].items.$get(
            {
              query: {
                sort: normalized.sort,
                limit: String(normalized.limit),
                ...(normalized.states ? { states: normalized.states } : {}),
                ...(normalized.decade ? { decade: normalized.decade } : {}),
                ...(normalized.season ? { season: normalized.season } : {}),
                ...(normalized.q ? { q: normalized.q } : {}),
                ...(pageParam ? { cursor: pageParam } : {}),
              },
            },
            {
              fetch: apiFetch({
                errorMessage: "視聴履歴の取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
        getNextPageParam: (last) => last.nextCursor ?? undefined,
      });
    },
  },

  summary: {
    all: [...WATCH_HISTORY_QUERY_KEY, "summary"] as const,
    userAll: (userId: string) =>
      [...WATCH_HISTORY_QUERY_KEY, "summary", userId] as const,
    key: (userId: string, year: number, tzOffsetMinutes: number) =>
      [
        ...WATCH_HISTORY_QUERY_KEY,
        "summary",
        userId,
        year,
        tzOffsetMinutes,
      ] as const,
    query: (args: {
      userId: string | null;
      year: number;
      tzOffsetMinutes: number;
    }) =>
      queryOptions({
        queryKey: args.userId
          ? watchHistoryQueries.summary.key(
              args.userId,
              args.year,
              args.tzOffsetMinutes,
            )
          : ([
              ...watchHistoryQueries.summary.all,
              args.year,
              args.tzOffsetMinutes,
            ] as const),
        queryFn: async () => {
          const res = await apiClient.me["watch-histories"].summary.$get(
            {
              query: {
                year: String(args.year),
                tzOffsetMinutes: String(args.tzOffsetMinutes),
              },
            },
            {
              fetch: apiFetch({
                errorMessage: "視聴履歴の取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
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
