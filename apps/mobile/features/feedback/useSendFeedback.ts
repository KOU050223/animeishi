import { useMutation } from "@tanstack/react-query";
import { apiClient, apiFetch } from "@mobile/lib/api";
import {
  ApiRequestError,
  readApiErrorCode,
  readRetryAfterSeconds,
} from "@mobile/lib/apiError";
import { apiErrorMessage } from "@mobile/lib/apiErrorMessages";

export type FeedbackCategory = "bug" | "request" | "other";

export const FEEDBACK_BODY_MAX_LENGTH = 2000;

export type SendFeedbackInput = {
  category: FeedbackCategory;
  body: string;
  appVersion?: string;
  platform?: string;
};

export function useSendFeedback() {
  // react-doctor-disable-next-line react-doctor/query-mutation-missing-invalidation -- 送信のみで、読み直すクエリがない
  return useMutation({
    mutationFn: async (input: SendFeedbackInput) => {
      const res = await apiClient.feedback.$post(
        { json: input },
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) => {
              const code = await readApiErrorCode(errorRes);
              return new ApiRequestError(
                errorRes.status,
                apiErrorMessage(code) ?? "送信に失敗しました",
                code,
                readRetryAfterSeconds(errorRes),
              );
            },
          }),
        },
      );
      return res.json();
    },
  });
}
