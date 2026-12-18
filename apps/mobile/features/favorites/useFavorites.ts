import { useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { trackEvent } from "@mobile/lib/events";
import { trackEventAttributes } from "@animeishi/observability";
import { hiraganaToKana } from "@mobile/lib/textNormalize";
import { invalidateCommonPoints } from "@mobile/features/users/useCommonPoints";
import { dedupeWorksById } from "@mobile/lib/queries/works";
import {
  favoriteQueries,
  type FavoriteIdsResponse,
  type FavoriteItem,
  type FavoritePageResponse,
  type FavoritesPagesParams,
} from "@mobile/lib/queries/favorites";

export type {
  FavoriteIdsResponse,
  FavoriteItem,
  FavoritePageResponse,
  FavoritesPagesParams,
};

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

export function useFavoriteIdsQuery() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...favoriteQueries.ids.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}

export function useFavoriteIds(): Set<number> {
  const { data } = useFavoriteIdsQuery();
  return useMemo(
    () => new Set(data?.annictWorkIds ?? []),
    [data?.annictWorkIds],
  );
}

export function useFavoritesPages(
  params: FavoritesPagesParams & { enabled?: boolean | undefined } = {},
) {
  const { isSignedIn, userId } = useAuth();
  const { enabled = true, ...pageParams } = params;

  const query = useInfiniteQuery({
    ...favoriteQueries.pages.query({
      userId: userId ?? null,
      ...pageParams,
    }),
    enabled: !!isSignedIn && !!userId && enabled,
  });

  const items = useMemo(() => {
    if (!query.data) return [];
    return dedupeWorksById(query.data.pages.flatMap((page) => page.items));
  }, [query.data]);

  const firstPage = query.data?.pages[0];

  return {
    ...query,
    items,
    totalCount: firstPage?.totalCount ?? 0,
    allCount: firstPage?.allCount ?? 0,
    hasData: query.data !== undefined,
  };
}

function removeFavoriteFromInfiniteData(
  data: InfiniteData<FavoritePageResponse> | undefined,
  annictWorkId: number,
): InfiniteData<FavoritePageResponse> | undefined {
  if (!data) return data;
  let removed = false;
  const pages = data.pages.map((page) => {
    const nextItems = page.items.filter(
      (item) => item.annictWorkId !== annictWorkId,
    );
    if (nextItems.length !== page.items.length) {
      removed = true;
      return { ...page, items: nextItems };
    }
    return page;
  });
  if (!removed) return data;
  return {
    ...data,
    pages: pages.map((page) => ({
      ...page,
      totalCount: Math.max(0, page.totalCount - 1),
      allCount: Math.max(0, page.allCount - 1),
    })),
  };
}

export function useAddFavorite() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const idsKey = userId
    ? favoriteQueries.ids.key(userId)
    : favoriteQueries.ids.all;
  const pagesAllKey = userId
    ? favoriteQueries.pages.userAll(userId)
    : favoriteQueries.pages.all;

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
    onMutate: async (annictWorkId) => {
      await queryClient.cancelQueries({ queryKey: idsKey });
      const prev = queryClient.getQueryData<FavoriteIdsResponse>(idsKey);
      const wasPresent = prev?.annictWorkIds.includes(annictWorkId) ?? false;
      if (prev && !wasPresent) {
        queryClient.setQueryData<FavoriteIdsResponse>(idsKey, {
          annictWorkIds: [annictWorkId, ...prev.annictWorkIds],
        });
      }
      return { wasPresent };
    },
    onError: (_error, annictWorkId, context) => {
      if (context?.wasPresent) return;
      queryClient.setQueryData<FavoriteIdsResponse>(idsKey, (old) =>
        old
          ? {
              annictWorkIds: old.annictWorkIds.filter(
                (id) => id !== annictWorkId,
              ),
            }
          : old,
      );
    },
    onSuccess: () => {
      invalidateCommonPoints(queryClient);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: idsKey });
      void queryClient.invalidateQueries({ queryKey: pagesAllKey });
    },
  });
}

export function useRemoveFavorite() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const idsKey = userId
    ? favoriteQueries.ids.key(userId)
    : favoriteQueries.ids.all;
  const pagesAllKey = userId
    ? favoriteQueries.pages.userAll(userId)
    : favoriteQueries.pages.all;

  return useMutation({
    mutationFn: async (annictWorkId: number) => {
      const res = await apiClient.me.favorites[":annictWorkId"].$delete(
        { param: { annictWorkId: String(annictWorkId) } },
        { fetch: apiFetch({ errorMessage: "推しの解除に失敗しました" }) },
      );
      const ct = res.headers.get("content-type") ?? "";
      return ct.includes("application/json") ? res.json() : null;
    },
    onMutate: async (annictWorkId) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: idsKey }),
        queryClient.cancelQueries({ queryKey: pagesAllKey }),
      ]);
      const previousIds = queryClient.getQueryData<FavoriteIdsResponse>(idsKey);
      const previousIndex =
        previousIds?.annictWorkIds.indexOf(annictWorkId) ?? -1;
      if (previousIds && previousIndex >= 0) {
        queryClient.setQueryData<FavoriteIdsResponse>(idsKey, {
          annictWorkIds: previousIds.annictWorkIds.filter(
            (id) => id !== annictWorkId,
          ),
        });
      }
      const previousPages = queryClient.getQueriesData<
        InfiniteData<FavoritePageResponse>
      >({
        queryKey: pagesAllKey,
      });
      queryClient.setQueriesData<InfiniteData<FavoritePageResponse>>(
        { queryKey: pagesAllKey },
        (cur) => removeFavoriteFromInfiniteData(cur, annictWorkId),
      );
      return { previousIndex, previousPages };
    },
    onError: (_error, annictWorkId, context) => {
      if (context && context.previousIndex >= 0) {
        queryClient.setQueryData<FavoriteIdsResponse>(idsKey, (old) => {
          if (!old || old.annictWorkIds.includes(annictWorkId)) return old;
          const next = [...old.annictWorkIds];
          next.splice(
            Math.min(context.previousIndex, next.length),
            0,
            annictWorkId,
          );
          return { annictWorkIds: next };
        });
      }
      for (const [key, snapshot] of context?.previousPages ?? []) {
        if (snapshot) {
          queryClient.setQueryData(key, snapshot);
        }
      }
    },
    onSuccess: () => {
      invalidateCommonPoints(queryClient);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: idsKey });
      void queryClient.invalidateQueries({ queryKey: pagesAllKey });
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
      trackEvent("favorite_toggle", trackEventAttributes({ action }));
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
