import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";

type FavoritesResponse = InferResponseType<
  (typeof apiClient.me)["favorites"]["$get"],
  200
>;
export type FavoriteItem = FavoritesResponse[number];

export const favoriteQueries = {
  all: ["favorites"] as const,
  key: (userId: string) => [...favoriteQueries.all, userId] as const,
  list: {
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? favoriteQueries.key(args.userId)
          : favoriteQueries.all,
        queryFn: async () => {
          const res = await apiClient.me.favorites.$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "推しの取得に失敗しました",
              }),
            },
          );
          return res.json() as Promise<FavoritesResponse>;
        },
      }),
  },
} as const;
