import { useEffect, useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { useWorkCatalogAccess } from "@mobile/features/annict";
import { dedupeWorksById, workQueries } from "@mobile/lib/queries/works";
import type { TierItem } from "./types";

export function useSeasonWorks(season: string) {
  const { isSignedIn } = useAuth();
  const { canBrowseWorks, isLoading: isAccessLoading } = useWorkCatalogAccess();

  const query = useInfiniteQuery({
    ...workQueries.search.query({ query: "", season }),
    enabled: !!isSignedIn && canBrowseWorks && !!season,
  });

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !query.isError) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, query.isError, fetchNextPage]);

  const works = useMemo<TierItem[]>(() => {
    const flat = (query.data?.pages ?? []).flatMap((page) => page.works);
    return dedupeWorksById(flat).map((w) => ({
      id: w.annictWorkId,
      title: w.title,
      imageUrl: w.hostedImageUrl,
    }));
  }, [query.data]);

  const isLoading =
    !query.isError &&
    (query.isLoading || hasNextPage === true || isFetchingNextPage);

  return {
    works,
    isLoading,
    isError: query.isError && works.length === 0,
    canBrowseWorks,
    isAccessLoading,
  };
}
