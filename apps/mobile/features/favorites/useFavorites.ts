import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { trackEvent } from "@mobile/lib/events";
import { TRACK_EVENT_KEYS } from "@animeishi/observability";
import { hiraganaToKana } from "@mobile/lib/textNormalize";
import { invalidateCommonPoints } from "@mobile/features/users/useCommonPoints";
import {
  favoriteQueries,
  type FavoriteItem,
} from "@mobile/lib/queries/favorites";

export type { FavoriteItem };

const FAVORITES_QUERY_KEY = favoriteQueries.all;

const favoritesQueryKey = (userId: string) => favoriteQueries.key(userId);

export function matchesFavoriteQuery(
  favorite: Pick<FavoriteItem, "title" | "titleKana" | "titleEn">,
  query: string,
): boolean {
  const normalizedQuery = query.toLowerCase();
  const normalizedTitleKana = hiraganaToKana(query);

  return (
    favorite.title.toLowerCase().includes(normalizedQuery) ||
    (favorite.titleEn ?? "").toLowerCase().includes(normalizedQuery) ||
    (favorite.titleKana ?? "").includes(normalizedTitleKana)
  );
}

export function nextFavoriteAction(
  favoriteIds: Set<number>,
  annictWorkId: number,
): "add" | "remove" {
  return favoriteIds.has(annictWorkId) ? "remove" : "add";
}

export function useFavorites() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...favoriteQueries.list.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}

export function useFavoriteIds(): Set<number> {
  const { data } = useFavorites();
  return useMemo(
    () => new Set((data ?? []).map((f) => f.annictWorkId)),
    [data],
  );
}

export function useAddFavorite() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (annictWorkId: number) => {
      const res = await apiClient.me.favorites[":annictWorkId"].$post(
        { param: { annictWorkId: String(annictWorkId) } },
        {
          fetch: apiFetch({
            annict: true,
            errorMessage: "推しの登録に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: () => {
      invalidateCommonPoints(queryClient);
      void queryClient.invalidateQueries({
        queryKey: userId ? favoritesQueryKey(userId) : FAVORITES_QUERY_KEY,
      });
    },
  });
}

export function useRemoveFavorite() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (annictWorkId: number) => {
      const res = await apiClient.me.favorites[":annictWorkId"].$delete(
        { param: { annictWorkId: String(annictWorkId) } },
        { fetch: apiFetch({ errorMessage: "推しの解除に失敗しました" }) },
      );
      const ct = res.headers.get("content-type") ?? "";
      return ct.includes("application/json") ? res.json() : null;
    },
    onSuccess: () => {
      invalidateCommonPoints(queryClient);
      void queryClient.invalidateQueries({
        queryKey: userId ? favoritesQueryKey(userId) : FAVORITES_QUERY_KEY,
      });
    },
  });
}

export function useToggleFavorite(
  favoriteIds: Set<number>,
  options?: { onError?: (error: unknown) => void },
) {
  const add = useAddFavorite();
  const remove = useRemoveFavorite();

  return {
    toggle: (annictWorkId: number) => {
      const action = nextFavoriteAction(favoriteIds, annictWorkId);
      trackEvent("favorite_toggle", { [TRACK_EVENT_KEYS.action]: action });
      const mutation = action === "remove" ? remove : add;
      // 呼び出し別コールバック（mutate の第2引数）は連続 mutate で
      // 前の呼び出し分が発火しないため、mutateAsync の promise で
      // 失敗を個別に拾う。
      void mutation
        .mutateAsync(annictWorkId)
        .catch((e: unknown) => options?.onError?.(e));
    },
    isPending: add.isPending || remove.isPending,
  };
}
