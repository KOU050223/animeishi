import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@mobile/lib/api";
import {
  ApiRequestError,
  readApiErrorCode,
  readRetryAfterSeconds,
} from "@mobile/lib/apiError";
import {
  apiErrorMessage,
  apiErrorMessageKey,
} from "@mobile/lib/apiErrorMessages";
import { PUBLIC_PROFILE_QUERY_KEY } from "@mobile/features/user/publicProfile";
import {
  FRIENDS_QUERY_KEY,
  FRIEND_REQUESTS_QUERY_KEY,
} from "@mobile/features/friends/useFriends";
import { COMMON_POINTS_QUERY_KEY } from "@mobile/features/users/useCommonPoints";
import { PUBLIC_WORK_LISTS_KEY } from "@mobile/features/work-lists/useWorkLists";
import { PUBLIC_TIER_LISTS_KEY } from "@mobile/features/tier-lists/usePublicTierLists";
import { PUBLIC_USERS_KEY } from "@mobile/features/users/usePublicUsers";
import { FRIEND_THANKS_QUERY_KEY } from "@mobile/features/friend-thanks/useFriendThanks";

import { blockQueries } from "@mobile/lib/queries/moderation";

export type { BlockedUserItem } from "@mobile/lib/queries/moderation";

const BLOCKS_QUERY_KEY = blockQueries.all;

export function getReportErrorMessage(error: unknown) {
  if (error instanceof ApiRequestError && error.status === 429) {
    const key = apiErrorMessageKey(error.code);
    if (key) return key;
  }
  return "通報に失敗しました";
}

const blocksQueryKey = blockQueries.key;

export const REPORT_REASONS = [
  "不適切なコンテンツ",
  "スパム・宣伝",
  "ハラスメント・嫌がらせ",
  "なりすまし",
  "その他",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export function useReportUser() {
  // react-doctor-disable-next-line react-doctor/query-mutation-missing-invalidation -- 通報は送信のみで、読み直すクエリがない
  return useMutation({
    mutationFn: async (input: { userId: string; reason: string }) => {
      const res = await apiClient.users[":id"].report.$post(
        { param: { id: input.userId }, json: { reason: input.reason } },
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) => {
              if (errorRes.status === 429) {
                const code = await readApiErrorCode(errorRes);
                return new ApiRequestError(
                  errorRes.status,
                  apiErrorMessage(code) ?? "通報の送信回数が上限に達しました",
                  code,
                  readRetryAfterSeconds(errorRes),
                );
              }
              return new ApiRequestError(errorRes.status, "通報に失敗しました");
            },
          }),
        },
      );
      return res.json();
    },
  });
}

export function useBlockUser() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (targetUserId: string) => {
      const res = await apiClient.users[":id"].block.$post(
        { param: { id: targetUserId } },
        {
          fetch: apiFetch({
            errorMessage: "ブロックに失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: (_data, targetUserId) => {
      queryClient.removeQueries({ queryKey: COMMON_POINTS_QUERY_KEY });
      void queryClient.invalidateQueries({
        queryKey: userId ? blocksQueryKey(userId) : BLOCKS_QUERY_KEY,
      });
      void queryClient.invalidateQueries({ queryKey: FRIENDS_QUERY_KEY });
      void queryClient.invalidateQueries({
        queryKey: FRIEND_REQUESTS_QUERY_KEY,
      });
      void queryClient.invalidateQueries({
        queryKey: [...PUBLIC_PROFILE_QUERY_KEY, targetUserId],
      });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_WORK_LISTS_KEY });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_TIER_LISTS_KEY });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_USERS_KEY });
      void queryClient.invalidateQueries({
        queryKey: FRIEND_THANKS_QUERY_KEY,
      });
    },
  });
}

export function useUnblockUser() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (targetUserId: string) => {
      const res = await apiClient.users[":id"].block.$delete(
        { param: { id: targetUserId } },
        {
          fetch: apiFetch({
            errorMessage: "ブロック解除に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: (_data, targetUserId) => {
      void queryClient.invalidateQueries({
        queryKey: userId ? blocksQueryKey(userId) : BLOCKS_QUERY_KEY,
      });
      void queryClient.invalidateQueries({ queryKey: FRIENDS_QUERY_KEY });
      void queryClient.invalidateQueries({
        queryKey: [...PUBLIC_PROFILE_QUERY_KEY, targetUserId],
      });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_WORK_LISTS_KEY });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_TIER_LISTS_KEY });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_USERS_KEY });
    },
  });
}

export function useBlockedUsers() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...blockQueries.list.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}
