import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { ApiRequestError, readApiErrorCode } from "@mobile/lib/apiError";
import { friendThanksQueries } from "@mobile/lib/queries/friendThanks";
import type { ThanksPresetKey } from "@mobile/lib/queries/friendThanks";

export type {
  ReceivedThanksItem,
  SentThanksItem,
  ThanksPresetKey,
} from "@mobile/lib/queries/friendThanks";

export const THANKS_PRESET_TEXT = {
  thanks_for_card: "名刺ありがとうございました！",
  enjoyed_talking: "お話しできて楽しかったです",
  see_you_again: "また会いましょう",
  recommendations: "今度おすすめ教えてください",
} as const satisfies Record<ThanksPresetKey, string>;

export const THANKS_PRESET_KEYS = Object.keys(
  THANKS_PRESET_TEXT,
) as ThanksPresetKey[];

export const FRIEND_THANKS_BODY_MAX_LENGTH = 60;

export const FRIEND_THANKS_QUERY_KEY = friendThanksQueries.all;

export function useFriendThanks() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...friendThanksQueries.list.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}

export function useFriendThanksFor(friendId: string | undefined) {
  const { data, ...rest } = useFriendThanks();
  return {
    received: (data?.received ?? []).filter((r) => r.userId === friendId),
    sent: (data?.sent ?? []).filter((r) => r.userId === friendId),
    ...rest,
  };
}

export function useUnreadThanksCount(): number {
  const { data } = useFriendThanks();
  return (data?.received ?? []).filter((r) => r.readAt === null).length;
}

export function useSendFriendThanks() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      friendId: string;
      presetKey: ThanksPresetKey;
      body: string | null;
    }) => {
      const res = await apiClient.me["friend-thanks"].$post(
        {
          json: {
            friendId: input.friendId,
            presetKey: input.presetKey,
            body: input.body,
          },
        },
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) => {
              const code = await readApiErrorCode(errorRes);
              if (errorRes.status === 409 && code === "daily_limit") {
                return new ApiRequestError(
                  errorRes.status,
                  "この相手へのお礼は今日すでに送っています",
                  code,
                );
              }
              if (errorRes.status === 404) {
                return new ApiRequestError(
                  404,
                  "お礼を送れる相手ではありません",
                );
              }
              return new ApiRequestError(
                errorRes.status,
                "お礼の送信に失敗しました",
              );
            },
          }),
        },
      );
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: FRIEND_THANKS_QUERY_KEY,
      });
    },
  });
}

export function useDeleteFriendThanks() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (thanksId: number) => {
      const res = await apiClient.me["friend-thanks"][":thanksId"].$delete(
        { param: { thanksId: String(thanksId) } },
        {
          fetch: apiFetch({
            errorMessage: "お礼の取り消しに失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: FRIEND_THANKS_QUERY_KEY,
      });
    },
  });
}

export function useMarkFriendThanksRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (friendId?: string) => {
      const res = await apiClient.me["friend-thanks"].read.$post(
        { json: friendId ? { friendId } : {} },
        {
          fetch: apiFetch({
            errorMessage: "既読の更新に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: FRIEND_THANKS_QUERY_KEY,
      });
    },
  });
}
