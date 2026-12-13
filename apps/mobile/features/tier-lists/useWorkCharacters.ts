import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { tierListQueries } from "@mobile/lib/queries/tierLists";
import { useWorkCatalogAccess } from "@mobile/features/annict";
import type { TierItem } from "./types";

export function useWorkCharacters(annictWorkId: number | null) {
  const { isSignedIn } = useAuth();
  const { canBrowseWorks, isLoading: isAccessLoading } = useWorkCatalogAccess();

  const query = useQuery({
    ...tierListQueries.workCharacters.query({ annictWorkId }),
    enabled: !!isSignedIn && canBrowseWorks && annictWorkId != null,
  });

  const characters = useMemo<TierItem[]>(
    () =>
      (query.data?.characters ?? []).map((c) => ({
        id: c.annictCharacterId,
        title: c.name,
        imageUrl: c.imageUrl,
      })),
    [query.data],
  );

  return {
    characters,
    workTitle: query.data?.work.title ?? null,
    isLoading: query.isLoading,
    isError: query.isError && characters.length === 0,
    canBrowseWorks,
    isAccessLoading,
  };
}
