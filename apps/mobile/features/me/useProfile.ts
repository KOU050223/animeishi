import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import type { InferRequestType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";
import { ApiRequestError, readApiErrorCode } from "@/lib/apiError";
import { apiErrorMessage } from "@/lib/apiErrorMessages";
import { profileQueries } from "@/lib/queries/profile";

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

export function useDeletionSummary() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...profileQueries.deletionSummary.query({ userId }),
    enabled: !!isSignedIn && !!userId,
  });
}

export async function submitDeletionFeedback(input: {
  reasons: string[];
  freeText?: string;
}): Promise<void> {
  await apiClient.me["deletion-feedback"].$post(
    { json: input },
    { fetch: apiFetch({ errorMessage: "回答の送信に失敗しました" }) },
  );
}

export function useDeleteAccount() {
  // react-doctor-disable-next-line react-doctor/query-mutation-missing-invalidation -- 成功後に呼び出し側が queryClient.clear() する
  return useMutation({
    mutationFn: async () => {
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
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: userId ? profileQueryKey(userId) : PROFILE_QUERY_KEY,
      });
    },
  });
}
