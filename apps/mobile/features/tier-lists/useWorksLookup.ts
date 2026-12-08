import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { useWorkCatalogAccess } from "@/features/annict";
import { workQueries } from "@/lib/queries/works";

export function useWorksLookup(ids: number[]) {
  const { isSignedIn } = useAuth();
  const { canBrowseWorks } = useWorkCatalogAccess();

  return useQuery({
    ...workQueries.lookup.query({ ids }),
    enabled: !!isSignedIn && canBrowseWorks && ids.length > 0,
  });
}
