import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@/lib/api";
import { ApiRequestError, readApiErrorCode } from "@/lib/apiError";
import { ACTIVITY_FEED_QUERY_KEY } from "@/features/feed/useActivityFeed";
import { FRIEND_WATCH_STORIES_QUERY_KEY } from "@/features/feed/useFriendWatchStories";
import { EXCHANGE_RECORDS_QUERY_KEY } from "@/features/exchange-records/useExchangeRecords";
import { FRIEND_THANKS_QUERY_KEY } from "@/features/friend-thanks/useFriendThanks";
import { PUBLIC_PROFILE_QUERY_KEY } from "@/features/user/publicProfile";
import { COMMON_POINTS_QUERY_KEY } from "@/features/users/useCommonPoints";
import { friendQueries } from "@/lib/queries/friends";
import type { AddFriendResponse } from "@/lib/queries/friends";

export type { FriendItem } from "@/lib/queries/friends";

export const FRIENDS_QUERY_KEY = friendQueries.all;
export const FRIEND_REQUESTS_QUERY_KEY = friendQueries.requests.all;

const friendsQueryKey = friendQueries.key;
const friendRequestsQueryKey = friendQueries.requests.key;

export function invalidateFriendRelatedQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string | null | undefined,
) {
  queryClient.removeQueries({ queryKey: COMMON_POINTS_QUERY_KEY });
  void queryClient.invalidateQueries({
    queryKey: userId ? friendsQueryKey(userId) : FRIENDS_QUERY_KEY,
  });
  void queryClient.invalidateQueries({
    queryKey: userId
      ? friendRequestsQueryKey(userId)
      : FRIEND_REQUESTS_QUERY_KEY,
  });
  void queryClient.invalidateQueries({ queryKey: ACTIVITY_FEED_QUERY_KEY });
  void queryClient.invalidateQueries({
    queryKey: EXCHANGE_RECORDS_QUERY_KEY,
  });
  void queryClient.invalidateQueries({ queryKey: FRIEND_THANKS_QUERY_KEY });
  void queryClient.invalidateQueries({
    queryKey: FRIEND_WATCH_STORIES_QUERY_KEY,
  });
  void queryClient.invalidateQueries({ queryKey: PUBLIC_PROFILE_QUERY_KEY });
}

export function useFriends() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...friendQueries.list.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}

const QR_TOKEN_REFETCH_INTERVAL_MS = 60_000;

export function useQrExchangeToken() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...friendQueries.qrToken.query({ userId }),
    enabled: !!isSignedIn && !!userId,
    refetchInterval: QR_TOKEN_REFETCH_INTERVAL_MS,
  });
}

export function useAddFriend() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      friendId: string;
      qrToken?: string | undefined;
      offlineToken?: string | undefined;
    }) => {
      const res = await apiClient.me.friends.$post(
        { json: input },
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) => {
              const code = await readApiErrorCode(errorRes);
              if (code === "qr_exchange_required") {
                return new ApiRequestError(
                  errorRes.status,
                  "QR の有効期限が切れています",
                  code,
                );
              }
              if (errorRes.status === 404) {
                return new ApiRequestError(404, "ユーザーが見つかりません");
              }
              if (errorRes.status === 400 || errorRes.status === 403) {
                return new ApiRequestError(
                  errorRes.status,
                  "このユーザーは追加できません",
                );
              }
              return new ApiRequestError(
                errorRes.status,
                "フレンド追加に失敗しました",
              );
            },
          }),
        },
      );
      return res.json() as Promise<AddFriendResponse>;
    },
    onSuccess: () => {
      invalidateFriendRelatedQueries(queryClient, userId);
    },
  });
}

export function useRemoveFriend() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (friendId: string) => {
      const res = await apiClient.me.friends[":friendId"].$delete(
        { param: { friendId } },
        {
          fetch: apiFetch({
            errorMessage: "フレンド削除に失敗しました",
          }),
        },
      );
      const ct = res.headers.get("content-type") ?? "";
      return ct.includes("application/json") ? res.json() : null;
    },
    onSuccess: () => {
      invalidateFriendRelatedQueries(queryClient, userId);
    },
  });
}
