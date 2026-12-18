import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import type { FavoritesSortKey } from "@mobile/features/favorites/favoritesSort";

export type FavoriteIdsResponse = InferResponseType<
  (typeof apiClient.me)["favorites"]["ids"]["$get"],
  200
>;

export type FavoritePageResponse = InferResponseType<
  (typeof apiClient.me)["favorites"]["items"]["$get"],
  200
>;
export type FavoriteItem = FavoritePageResponse["items"][number];

export type FavoritesPagesParams = {
  sort?: FavoritesSortKey | undefined;
  q?: string | undefined;
  limit?: number | undefined;
};

type NormalizedFavoritesPagesParams = {
  sort: FavoritesSortKey;
  q: string;
  limit: number;
};

const DEFAULT_PAGE_LIMIT = 30;

function normalizeFavoritesPagesParams(
  params: FavoritesPagesParams,
): NormalizedFavoritesPagesParams {
  return {
    sort: params.sort ?? "addedAt",
    q: params.q?.trim() ?? "",
    limit: params.limit ?? DEFAULT_PAGE_LIMIT,
  };
}

export const favoriteQueries = {
  all: ["favorites"] as const,

  ids: {
    all: ["favorites", "ids"] as const,
    key: (userId: string) => ["favorites", "ids", userId] as const,
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? favoriteQueries.ids.key(args.userId)
          : favoriteQueries.ids.all,
        queryFn: async () => {
          const res = await apiClient.me.favorites.ids.$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "推しの取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },

  pages: {
    all: ["favorites", "pages"] as const,
    userAll: (userId: string) => ["favorites", "pages", userId] as const,
    key: (userId: string, params: FavoritesPagesParams) =>
      [
        "favorites",
        "pages",
        userId,
        normalizeFavoritesPagesParams(params),
      ] as const,
    query: (args: { userId: string | null } & FavoritesPagesParams) => {
      const normalized = normalizeFavoritesPagesParams(args);
      return infiniteQueryOptions({
        queryKey: args.userId
          ? favoriteQueries.pages.key(args.userId, args)
          : ([...favoriteQueries.pages.all, normalized] as const),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }) => {
          const res = await apiClient.me.favorites.items.$get(
            {
              query: {
                sort: normalized.sort,
                limit: String(normalized.limit),
                ...(normalized.q ? { q: normalized.q } : {}),
                ...(pageParam ? { cursor: pageParam } : {}),
              },
            },
            {
              fetch: apiFetch({
                errorMessage: "推しの取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
        getNextPageParam: (last) => last.nextCursor ?? undefined,
      });
    },
  },
} as const;
