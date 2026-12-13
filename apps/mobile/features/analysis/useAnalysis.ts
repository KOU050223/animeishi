import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import {
  ApiRequestError,
  readApiErrorCode,
  readRetryAfterSeconds,
} from "@mobile/lib/apiError";
import { apiErrorMessage } from "@mobile/lib/apiErrorMessages";
import { useAnnictConnection } from "@mobile/features/annict";
import { WATCH_HISTORY_QUERY_KEY } from "@mobile/features/watch-history/watchHistoryKey";
import {
  analysisQueries,
  type GetAnalysisResponse,
  type GenerateAnalysisResponse,
} from "@mobile/lib/queries/analysis";

export type AnalysisResult = NonNullable<GetAnalysisResponse["analysis"]>;

export const ANALYSIS_QUERY_KEY = analysisQueries.all;

const analysisQueryKey = (userId: string) => analysisQueries.key(userId);

export function useAnalysis() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...analysisQueries.result.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}

export function useGenerateAnalysis() {
  const { userId } = useAuth();
  const { isConnected } = useAnnictConnection();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<GenerateAnalysisResponse> => {
      if (isConnected) {
        await apiClient.me["watch-histories"].$get(
          {},
          {
            fetch: apiFetch({
              annict: true,
              errorMessage:
                "視聴履歴の同期に失敗しました。時間をおいて再度お試しください",
            }),
          },
        );
      }
      const res = await apiClient.me.analysis.$post(undefined, {
        fetch: apiFetch({
          onHttpError: async (errorRes) => {
            const code = await readApiErrorCode(errorRes);
            return new ApiRequestError(
              errorRes.status,
              apiErrorMessage(code) ??
                (code === "watch_history_required"
                  ? "分析するには視聴履歴が必要です。まず Annict と連携して作品を記録してください"
                  : "分析に失敗しました。時間をおいて再度お試しください"),
              code,
              readRetryAfterSeconds(errorRes),
            );
          },
        }),
      });
      return readOkJson(res);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: userId ? analysisQueryKey(userId) : ANALYSIS_QUERY_KEY,
      });
      void queryClient.invalidateQueries({
        queryKey: userId
          ? [...WATCH_HISTORY_QUERY_KEY, userId]
          : WATCH_HISTORY_QUERY_KEY,
      });
    },
  });
}
