import { useEffect, useState } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { useWorkCatalogAccess } from "@mobile/features/annict";
import {
  dedupeWorksById,
  workQueries,
  type WorksSearchResponse,
} from "@mobile/lib/queries/works";
import { sortAnimeList } from "@mobile/features/works/animeListSortFilter";
import type {
  AnimeListSortKey,
  AnimeListSortOrder,
} from "@mobile/features/works/animeListSortFilter";

const SEARCH_DEBOUNCE_MS = 300;

export type AnimeTitle = WorksSearchResponse["works"][number];

export type {
  AnimeListSortKey as SortKey,
  AnimeListSortOrder as SortOrder,
} from "@mobile/features/works/animeListSortFilter";

export { dedupeWorksById } from "@mobile/lib/queries/works";

export const ANIME_LIST_QUERY_KEY = workQueries.search.all;

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function useAnimeList(
  query: string,
  season?: string,
  options: { fetchAllPages?: boolean } = {},
) {
  const { isSignedIn } = useAuth();
  const { canBrowseWorks, isLoading: isAccessLoading } = useWorkCatalogAccess();
  const trimmed = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  const isSeason = trimmed.length === 0;

  const result = useInfiniteQuery({
    ...workQueries.search.query({ query: trimmed, season }),
    enabled: !!isSignedIn && canBrowseWorks,
    placeholderData: keepPreviousData,
  });

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = result;

  const fetchAllPages = isSeason || options.fetchAllPages === true;
  useEffect(() => {
    if (
      fetchAllPages &&
      hasNextPage &&
      !isFetchingNextPage &&
      !result.isError
    ) {
      void fetchNextPage();
    }
  }, [
    fetchAllPages,
    hasNextPage,
    isFetchingNextPage,
    result.isError,
    fetchNextPage,
  ]);

  const works = (() => {
    const flat = result.data?.pages.flatMap((page) => page.works);
    return flat ? dedupeWorksById(flat) : undefined;
  })();
  const lastPage = result.data?.pages.at(-1);

  return {
    ...result,
    data: works,
    canBrowseWorks,
    isAccessLoading,
    isSeason,
    hasNextPage: lastPage?.hasNextPage ?? false,
    endCursor: lastPage?.endCursor ?? null,
  };
}

export function usePrefetchSeasonWorks(
  seasons: readonly string[],
  enabled: boolean,
) {
  const { isSignedIn } = useAuth();
  const { canBrowseWorks } = useWorkCatalogAccess();
  const queryClient = useQueryClient();
  const canPrefetch = enabled && !!isSignedIn && canBrowseWorks;
  const seasonsKey = seasons.join(",");

  useEffect(() => {
    if (!canPrefetch || seasonsKey === "") return;
    for (const season of seasonsKey.split(",")) {
      const options = workQueries.search.query({ query: "", season });
      void queryClient.prefetchInfiniteQuery(options).then(() => {
        // prefetchInfiniteQuery はエラーを握り潰して resolve するため、
        // 終了後にクエリ状態を見て失敗を拾う。既にデータを持つエントリの
        // 再取得失敗（error でも data 残存）は消さない。
        const state = queryClient.getQueryState(options.queryKey);
        if (state?.status === "error" && state.data === undefined) {
          queryClient.removeQueries({
            queryKey: options.queryKey,
            exact: true,
          });
        }
      });
    }
  }, [canPrefetch, seasonsKey, queryClient]);
}

export function useSortedAnimeList(
  data: AnimeTitle[] | undefined,
  sortKey: AnimeListSortKey,
  sortOrder: AnimeListSortOrder,
) {
  return data ? sortAnimeList(data, sortKey, sortOrder) : [];
}
