import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";
import { useAnnictConnection } from "./useAnnictConnection";

const WORK_CATALOG_STATUS_QUERY_KEY = ["works", "catalog-status"] as const;

export type WorkCatalogAccess = {
  canBrowseWorks: boolean;
  isConnected: boolean;
  isLoading: boolean;
};

export function useWorkCatalogAccess(): WorkCatalogAccess {
  const { isSignedIn } = useAuth();
  const { isConnected, isLoading: isConnectionLoading } = useAnnictConnection();

  const status = useQuery({
    queryKey: WORK_CATALOG_STATUS_QUERY_KEY,
    enabled: !!isSignedIn && !isConnectionLoading && !isConnected,
    queryFn: async () => {
      const res = await apiClient.works["catalog-status"].$get(
        {},
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) =>
              new Error(`catalog-status failed (${errorRes.status})`),
          }),
        },
      );
      return res.json() as Promise<
        InferResponseType<
          (typeof apiClient.works)["catalog-status"]["$get"],
          200
        >
      >;
    },
  });

  const sharedCatalogAvailable = status.data?.sharedCatalogAvailable ?? false;
  return {
    canBrowseWorks: isConnected || sharedCatalogAvailable,
    isConnected,
    isLoading: isConnectionLoading || (!isConnected && status.isLoading),
  };
}
