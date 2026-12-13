import { useQuery } from "@tanstack/react-query";
import { annictTokenStorage } from "@mobile/lib/annictToken/storage";
import { ANNICT_CONNECTION_QUERY_KEY } from "./connectionKey";
import { type UseAnnictConnection } from "./useAnnictConnection";

export function useAnnictConnection(): UseAnnictConnection {
  const query = useQuery({
    queryKey: ANNICT_CONNECTION_QUERY_KEY,
    queryFn: async () => {
      const token = await annictTokenStorage.get();
      return { connected: token != null };
    },
  });

  return {
    isConnected: query.data?.connected ?? false,
    isLoading: query.isLoading,
    refetch: query.refetch,
  };
}
