import { useEffect } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { dedupeWorksById, workQueries } from "@mobile/lib/queries/works";

/** 未ログインでも見られるシーズン・年別の作品一覧。並び替えのため全ページを取る */
export function usePublicSeasonWorks(season: string) {
  const result = useInfiniteQuery({
    ...workQueries.publicSeason.query(season),
    placeholderData: keepPreviousData,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = result;

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);

  const flat = result.data?.pages.flatMap((page) => page.works);
  return { ...result, works: flat ? dedupeWorksById(flat) : undefined };
}
