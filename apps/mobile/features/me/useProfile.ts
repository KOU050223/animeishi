import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import type { InferRequestType } from "hono/client";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { ApiRequestError, readApiErrorCode } from "@mobile/lib/apiError";
import { apiErrorMessage } from "@mobile/lib/apiErrorMessages";
import { profileQueries } from "@mobile/lib/queries/profile";
import { publicProfileKeys } from "@mobile/features/user/publicProfile";

export type ProfileUpdateInput = InferRequestType<
  (typeof apiClient.me.profile)["$put"]
>["json"];

export const PROFILE_QUERY_KEY = profileQueries.all;

const profileQueryKey = (userId: string) => profileQueries.key(userId);

export function useProfile() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...profileQueries.me.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}

export function useHandleAvailability(handle: string) {
  const { isSignedIn, userId } = useAuth();
  return useQuery({
    queryKey: ["handle-availability", userId, handle],
    queryFn: async () => {
      const res = await apiClient.me["handle-availability"].$get(
        { query: { handle } },
        {
          fetch: apiFetch({
            errorMessage: "ハンドルの確認に失敗しました",
          }),
        },
      );
      return res.json();
    },
    enabled: !!isSignedIn && !!userId && handle.length > 0,
    retry: false,
  });
}

export function useDeletionSummary() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...profileQueries.deletionSummary.query({ userId }),
    enabled: !!isSignedIn && !!userId,
  });
}

const FEEDBACK_TIMEOUT_MS = 3000;

export type DeletionFeedbackInput = {
  reasons: string[];
  freeText?: string;
};

async function submitDeletionFeedbackWithTimeout(
  feedback: DeletionFeedbackInput,
): Promise<void> {
  const sent = apiClient.me["deletion-feedback"]
    .$post(
      { json: feedback },
      { fetch: apiFetch({ errorMessage: "回答の送信に失敗しました" }) },
    )
    .catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    sent,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, FEEDBACK_TIMEOUT_MS);
    }),
  ]);
  if (timer !== undefined) clearTimeout(timer);
}

export function useDeleteAccount() {
  // react-doctor-disable-next-line react-doctor/query-mutation-missing-invalidation -- 成功後に呼び出し側が queryClient.clear() する
  return useMutation({
    mutationFn: async (feedback?: DeletionFeedbackInput) => {
      if (
        feedback &&
        (feedback.reasons.length > 0 || (feedback.freeText?.length ?? 0) > 0)
      ) {
        await submitDeletionFeedbackWithTimeout(feedback);
      }
      await apiClient.me.$delete(
        {},
        {
          fetch: apiFetch({
            errorMessage: "アカウントの削除に失敗しました",
          }),
        },
      );
      return null;
    },
  });
}

export function useUpdateProfile() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: ProfileUpdateInput) => {
      const res = await apiClient.me.profile.$put(
        { json: input },
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) => {
              const code = await readApiErrorCode(errorRes);
              return new ApiRequestError(
                errorRes.status,
                apiErrorMessage(code) ??
                  (errorRes.status === 400
                    ? "入力内容に誤りがあります"
                    : "プロフィールの更新に失敗しました"),
                code,
              );
            },
          }),
        },
      );
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.setQueryData(
        userId ? profileQueryKey(userId) : PROFILE_QUERY_KEY,
        data,
      );
      void queryClient.invalidateQueries({
        queryKey: userId ? profileQueryKey(userId) : PROFILE_QUERY_KEY,
      });
      void queryClient.invalidateQueries({ queryKey: publicProfileKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["handle-availability"] });
    },
  });
}
