import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@mobile/lib/api";

const API_VERSION_QUERY_KEY = ["apiVersion"] as const;

export function useApiVersion() {
  return useQuery({
    queryKey: API_VERSION_QUERY_KEY,
    queryFn: async () => {
      const res = await apiClient.health.$get();
      if (!res.ok) throw new Error("API バージョンの取得に失敗しました");
      return res.json();
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}
