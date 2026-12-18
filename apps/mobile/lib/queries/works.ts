import {
  infiniteQueryOptions,
  queryOptions,
  type InfiniteData,
} from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { WORKS_LOOKUP_MAX_IDS } from "@animeishi/shared";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { ACHIEVEMENTS_QUERY_KEY } from "@mobile/lib/queries/achievements";
import {
  WATCH_HISTORY_QUERY_KEY,
  WATCH_HISTORY_WRITE_SCOPE,
} from "@mobile/features/watch-history/watchHistoryKey";
import type {
  WatchHistoryIndexResponse,
  WatchHistoryPageResponse,
} from "@mobile/lib/queries/watchHistories";

export function dedupeWorksById<T extends { annictWorkId: number }>(
  works: readonly T[],
): T[] {
  const seen = new Set<number>();
  return works.filter((w) => {
    if (seen.has(w.annictWorkId)) return false;
    seen.add(w.annictWorkId);
    return true;
  });
}

export type WorksSearchResponse = InferResponseType<
  typeof apiClient.works.search.$get,
  200
>;
export type WorkDetailResponse = InferResponseType<
  (typeof apiClient.works)[":annictWorkId"]["$get"],
  200
>;
export type WorkDetail = NonNullable<WorkDetailResponse["work"]>;
export type WorkEpisodesResponse = InferResponseType<
  (typeof apiClient.works)[":annictWorkId"]["episodes"]["$get"],
  200
>;
export type WorkEpisode = WorkEpisodesResponse["episodes"][number];
type WorkCandidatesResponse = InferResponseType<
  typeof apiClient.works.candidates.$get,
  200
>;
export type WorkCandidate = WorkCandidatesResponse["works"][number];
type WorksLookupResponse = InferResponseType<
  typeof apiClient.works.lookup.$get,
  200
>;

async function fetchWorksSearchPage(params: {
  query: string;
  season: string | undefined;
  pageParam: string | undefined;
}): Promise<WorksSearchResponse> {
  const queryParams =
    params.query !== ""
      ? {
          title: params.query,
          ...(params.pageParam ? { after: params.pageParam } : {}),
        }
      : {
          ...(params.season ? { season: params.season } : {}),
          ...(params.pageParam ? { after: params.pageParam } : {}),
        };
  const res = await apiClient.works.search.$get(
    { query: queryParams },
    {
      fetch: apiFetch({
        annict: true,
        errorMessage: "作品の検索に失敗しました",
      }),
    },
  );
  return readOkJson(res);
}

export type PublicSeasonWorksResponse = InferResponseType<
  typeof apiClient.public.works.season.$get,
  200
>;

async function fetchPublicSeasonWorksPage(
  season: string,
  pageParam: string | undefined,
): Promise<PublicSeasonWorksResponse> {
  const res = await apiClient.public.works.season.$get(
    { query: { season, ...(pageParam ? { after: pageParam } : {}) } },
    {
      fetch: apiFetch({
        allowGuest: true,
        errorMessage: "作品の検索に失敗しました",
      }),
    },
  );
  return readOkJson(res);
}

export const workQueries = {
  all: ["works"] as const,

  search: {
    all: ["works", "search"] as const,
    titleKey: (title: string) =>
      [...workQueries.search.all, "title", title] as const,
    seasonKey: (season: string) =>
      [...workQueries.search.all, "season", season] as const,
    key: (query: string, season: string | undefined) =>
      query !== ""
        ? workQueries.search.titleKey(query)
        : season
          ? workQueries.search.seasonKey(season)
          : ([...workQueries.search.all, "season", "__current__"] as const),
    query: (args: { query: string; season: string | undefined }) =>
      infiniteQueryOptions({
        queryKey: workQueries.search.key(args.query, args.season),
        initialPageParam: undefined as string | undefined,
        queryFn: ({ pageParam }) =>
          fetchWorksSearchPage({
            query: args.query,
            season: args.season,
            pageParam,
          }),
        getNextPageParam: (last) =>
          last.hasNextPage ? (last.endCursor ?? undefined) : undefined,
      }),
  },

  publicSeason: {
    all: ["works", "public-season"] as const,
    key: (season: string) => [...workQueries.publicSeason.all, season] as const,
    query: (season: string) =>
      infiniteQueryOptions({
        queryKey: workQueries.publicSeason.key(season),
        initialPageParam: undefined as string | undefined,
        queryFn: ({ pageParam }) =>
          fetchPublicSeasonWorksPage(season, pageParam),
        getNextPageParam: (last) =>
          last.hasNextPage ? (last.endCursor ?? undefined) : undefined,
      }),
  },

  detail: {
    all: ["works", "detail"] as const,
    key: (userId: string, annictWorkId: number) =>
      [...workQueries.detail.all, userId, annictWorkId] as const,
    query: (args: {
      userId: string | null;
      annictWorkId: number;
      isConnected: boolean;
    }) =>
      queryOptions({
        queryKey: args.userId
          ? workQueries.detail.key(args.userId, args.annictWorkId)
          : workQueries.detail.all,
        queryFn: async ({ client }) => {
          const res = await apiClient.works[":annictWorkId"].$get(
            { param: { annictWorkId: String(args.annictWorkId) } },
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "作品情報の取得に失敗しました",
              }),
            },
          );
          const json = await readOkJson(res);
          const writesPending =
            client.isMutating({
              predicate: (m) =>
                m.options.scope?.id === WATCH_HISTORY_WRITE_SCOPE,
            }) > 0;
          if (!writesPending && args.userId && args.isConnected) {
            const indexKey = [
              ...WATCH_HISTORY_QUERY_KEY,
              "index",
              args.userId,
            ] as const;
            const updatedAt = client.getQueryState(indexKey)?.dataUpdatedAt;
            client.setQueryData<WatchHistoryIndexResponse>(
              indexKey,
              (old) => {
                if (!old) return undefined;
                const index = old.items.findIndex(
                  (item) => item.annictWorkId === args.annictWorkId,
                );
                const existing = old.items[index];
                // 変化が無いときは undefined を返して書き込み自体を行わない
                // （setQueryData は同じ配列を返しても dataUpdatedAt を更新する）。
                if (existing == null || json.work == null) return undefined;
                if (existing.state === json.work.state) return undefined;
                const state = json.work.state;
                if (state == null) {
                  return {
                    ...old,
                    items: old.items.filter(
                      (item) => item.annictWorkId !== args.annictWorkId,
                    ),
                  };
                }
                return {
                  ...old,
                  items: old.items.map((item, i) =>
                    i === index ? { ...item, state } : item,
                  ),
                };
              },
              updatedAt == null ? undefined : { updatedAt },
            );

            const pagesAllKey = [
              ...WATCH_HISTORY_QUERY_KEY,
              "pages",
              args.userId,
            ] as const;
            const nextState = json.work?.state;
            if (json.work != null) {
              client.setQueriesData<InfiniteData<WatchHistoryPageResponse>>(
                { queryKey: pagesAllKey },
                (old) => {
                  if (!old) return undefined;
                  let changed = false;
                  const pages = old.pages.map((page) => {
                    const idx = page.items.findIndex(
                      (item) => item.annictWorkId === args.annictWorkId,
                    );
                    if (idx < 0) return page;
                    const existing = page.items[idx];
                    if (!existing || existing.state === nextState) return page;
                    changed = true;
                    if (nextState == null) {
                      return {
                        ...page,
                        items: page.items.filter(
                          (item) => item.annictWorkId !== args.annictWorkId,
                        ),
                      };
                    }
                    return {
                      ...page,
                      items: page.items.map((item, i) =>
                        i === idx ? { ...item, state: nextState } : item,
                      ),
                    };
                  });
                  if (!changed) return undefined;
                  return { ...old, pages };
                },
              );
            }
          }
          return json;
        },
      }),
  },

  episodes: {
    all: ["works", "episodes"] as const,
    key: (userId: string, annictWorkId: number) =>
      [...workQueries.episodes.all, userId, annictWorkId] as const,
    query: (args: { userId: string | null; annictWorkId: number }) =>
      queryOptions({
        queryKey: args.userId
          ? workQueries.episodes.key(args.userId, args.annictWorkId)
          : workQueries.episodes.all,
        queryFn: async ({ client }) => {
          const res = await apiClient.works[":annictWorkId"].episodes.$get(
            { param: { annictWorkId: String(args.annictWorkId) } },
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "話数情報の取得に失敗しました",
              }),
            },
          );
          const json = await readOkJson(res);
          void client.invalidateQueries({
            queryKey: ACHIEVEMENTS_QUERY_KEY,
          });
          return json;
        },
      }),
  },

  candidates: {
    all: ["works", "candidates"] as const,
    key: (title: string) => [...workQueries.candidates.all, title] as const,
    query: (args: { title: string }) =>
      queryOptions({
        queryKey: workQueries.candidates.key(args.title),
        queryFn: async () => {
          const res = await apiClient.works.candidates.$get(
            { query: { title: args.title || undefined } },
            {
              fetch: apiFetch({
                errorMessage: "作品候補の取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },

  lookup: {
    all: ["works", "lookup"] as const,
    key: (ids: readonly number[]) =>
      [...workQueries.lookup.all, ids.join(",")] as const,
    query: (args: { ids: readonly number[] }) =>
      queryOptions({
        queryKey: workQueries.lookup.key(args.ids),
        queryFn: async () => {
          const fetchBatch = async (chunk: number[]) => {
            const res = await apiClient.works.lookup.$get(
              { query: { ids: chunk.join(",") } },
              {
                fetch: apiFetch({
                  annict: true,
                  errorMessage: "作品の取得に失敗しました",
                }),
              },
            );
            return (await readOkJson(res)).works;
          };
          const works: WorksLookupResponse["works"] = [];
          for (let i = 0; i < args.ids.length; i += WORKS_LOOKUP_MAX_IDS) {
            works.push(
              // react-doctor-disable-next-line react-doctor/async-await-in-loop -- 上記のとおり意図して直列にしている
              ...(await fetchBatch(
                args.ids.slice(i, i + WORKS_LOOKUP_MAX_IDS),
              )),
            );
          }
          return { works: dedupeWorksById(works) };
        },
      }),
  },
} as const;
