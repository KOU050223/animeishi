import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { useWorkCatalogAccess } from "@mobile/features/annict";
import { workQueries } from "@mobile/lib/queries/works";

export type { WorkDetail } from "@mobile/lib/queries/works";

export const WORK_DETAIL_QUERY_KEY = workQueries.detail.all;
export const workDetailQueryKey = workQueries.detail.key;

export function useWorkDetail(annictWorkId: number | null) {
  const { isSignedIn, userId } = useAuth();
  const { canBrowseWorks, isConnected } = useWorkCatalogAccess();

  return useQuery({
    ...workQueries.detail.query({
      userId: userId ?? null,
      annictWorkId: annictWorkId ?? 0,
      isConnected,
    }),
    enabled: !!isSignedIn && !!userId && canBrowseWorks && annictWorkId != null,
  });
}
