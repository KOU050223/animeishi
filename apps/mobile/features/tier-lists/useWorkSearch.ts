import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { tierListQueries } from "@mobile/lib/queries/tierLists";
import { useWorkCatalogAccess } from "@mobile/features/annict";

const SEARCH_DEBOUNCE_MS = 300;

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function useWorkSearch(query: string, enabled = true) {
  const { isSignedIn } = useAuth();
  const { canBrowseWorks } = useWorkCatalogAccess();
  const trimmed = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);

  const result = useQuery({
    ...tierListQueries.workSearch.query({ title: trimmed }),
    enabled:
      enabled &&
      !!isSignedIn &&
      canBrowseWorks &&
      trimmed.length > 0 &&
      query.trim() === trimmed,
    placeholderData: keepPreviousData,
  });

  return {
    ...result,
    works: result.data?.works ?? [],
    hasQuery: query.trim().length > 0,
    hasMore: result.data?.hasNextPage ?? false,
    resultsStale: query.trim() !== trimmed || result.isPlaceholderData,
  };
}
