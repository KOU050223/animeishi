import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { useWorkCatalogAccess } from "@mobile/features/annict";
import { workQueries } from "@mobile/lib/queries/works";

export function useWorksLookup(ids: number[]) {
  const { isSignedIn } = useAuth();
  const { canBrowseWorks } = useWorkCatalogAccess();

  return useQuery({
    ...workQueries.lookup.query({ ids }),
    enabled: !!isSignedIn && canBrowseWorks && ids.length > 0,
  });
}
