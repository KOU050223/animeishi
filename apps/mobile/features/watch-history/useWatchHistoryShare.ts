import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@/lib/api";
import { watchHistoryQueries } from "@/lib/queries/watchHistories";

export function buildWatchHistoryShareUrl(
  shareToken: string,
  webBaseUrl: string,
): string {
  return `${webBaseUrl.replace(/\/+$/, "")}/share/watch-history/${encodeURIComponent(shareToken)}`;
}

export function useWatchHistoryShareStatus() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...watchHistoryQueries.share.status.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}

export function useShareWatchHistory() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.me["watch-histories"].share.$post(
        {},
        {
          fetch: apiFetch({
            errorMessage: "共有リンクの発行に失敗しました",
          }),
        },
      );
      return res.json() as Promise<{ shareToken: string }>;
    },
    onSuccess: (data) => {
      if (!userId) return;
      queryClient.setQueryData(watchHistoryQueries.share.key(userId), {
        shareToken: data.shareToken,
      });
    },
  });
}

export function useUnshareWatchHistory() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.me["watch-histories"].share.$delete(
        {},
        {
          fetch: apiFetch({
            errorMessage: "共有リンクの解除に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: () => {
      if (!userId) return;
      queryClient.setQueryData(watchHistoryQueries.share.key(userId), {
        shareToken: null,
      });
    },
  });
}
