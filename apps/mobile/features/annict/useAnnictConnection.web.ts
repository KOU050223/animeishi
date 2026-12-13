import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import {
  apiClient,
  apiFetch,
  clerkSessionToken,
  readOkJson,
} from "@mobile/lib/api";
import { ApiRequestError } from "@mobile/lib/apiError";
import { ANNICT_CONNECTION_QUERY_KEY } from "./connectionKey";
import { type UseAnnictConnection } from "./useAnnictConnection";

export function useAnnictConnection(): UseAnnictConnection {
  const { isLoaded, isSignedIn, userId } = useAuth();

  const query = useQuery({
    queryKey: [...ANNICT_CONNECTION_QUERY_KEY, userId],
    enabled: !!isSignedIn && !!userId,
    queryFn: async () => {
      const clerkToken = await clerkSessionToken();
      if (!clerkToken) return { connected: false };
      try {
        const res = await apiClient.me.annict.$get(
          {},
          {
            fetch: apiFetch({
              onHttpError: async (errorRes) =>
                new ApiRequestError(errorRes.status, "annict status failed"),
            }),
          },
        );
        const body = await readOkJson(res);
        return { connected: body.connected };
      } catch (error) {
        if (error instanceof ApiRequestError) return { connected: false };
        throw error;
      }
    },
  });

  return {
    isConnected: (!!isSignedIn && query.data?.connected) ?? false,
    // Clerk のセッション復元中（isLoaded=false）はクエリが disabled で
    // query.isLoading が立たない。連携状態が未確定の間もロード中として返し、
    // 呼び出し側が「未連携」と誤表示しないようにする。
    isLoading: !isLoaded || query.isLoading,
    refetch: query.refetch,
  };
}
