import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import type { InferRequestType } from "hono/client";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { workRatingQueries } from "@mobile/lib/queries/workRatings";
import type { WorkRatingResponse } from "@mobile/lib/queries/workRatings";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

type UpsertRequest = InferRequestType<
  (typeof apiClient.me)["work-ratings"][":annictWorkId"]["$put"]
>["json"];

export type WorkRating = NonNullable<WorkRatingResponse["rating"]>;

export const WORK_RATING_LABELS: Record<WorkRating, TranslationKey> = {
  bad: "イマイチ",
  good: "良い",
  great: "最高",
};

export const WORK_RATING_QUERY_KEY = workRatingQueries.all;

const WORK_RATING_WRITE_SCOPE = "work-rating-write";

export interface WorkRatingError extends Error {
  rolledBack?: boolean;
}

export function useWorkRating(annictWorkId: number | null) {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...workRatingQueries.detail.query({
      userId: userId ?? null,
      annictWorkId,
    }),
    enabled: !!isSignedIn && !!userId && annictWorkId != null,
  });
}

type RatingMutationContext = {
  previous: WorkRatingResponse | undefined;
};

function rollbackIfUnchanged(
  queryClient: ReturnType<typeof useQueryClient>,
  queryKey: readonly unknown[],
  expected: WorkRating | null,
  context: RatingMutationContext | undefined,
  error: unknown,
) {
  if (context?.previous === undefined) return;
  const current =
    queryClient.getQueryData<WorkRatingResponse>(queryKey)?.rating;
  const rolledBack = current === expected;
  if (rolledBack) {
    queryClient.setQueryData<WorkRatingResponse>(queryKey, context.previous);
  }
  if (error instanceof Error) {
    (error as WorkRatingError).rolledBack = rolledBack;
  }
}

// 他の書き込みが残っている間は再取得しない（useWatchHistory と同じ理由:
// PUT 未反映のサーバー状態でキャッシュを上書きして楽観値が一瞬巻き戻る
// のを防ぐ）。onSettled は pending→settled 前に呼ばれるため、自分を含め
// 1 件以下なら「自分が最後」として invalidate する。
function invalidateWhenLast(
  queryClient: ReturnType<typeof useQueryClient>,
  queryKey: readonly unknown[],
) {
  const pending = queryClient.isMutating({
    predicate: (mutation) =>
      mutation.options.scope?.id === WORK_RATING_WRITE_SCOPE,
  });
  if (pending <= 1) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

export function useUpsertWorkRating(annictWorkId: number) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const queryKey =
    userId != null
      ? workRatingQueries.detail.key(userId, annictWorkId)
      : workRatingQueries.all;

  return useMutation({
    scope: { id: WORK_RATING_WRITE_SCOPE },
    mutationFn: async (data: UpsertRequest) => {
      const res = await apiClient.me["work-ratings"][":annictWorkId"].$put(
        {
          param: { annictWorkId: String(annictWorkId) },
          json: data,
        },
        {
          fetch: apiFetch({
            annict: true,
            errorMessage: "評価の保存に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onMutate: async (data): Promise<RatingMutationContext> => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<WorkRatingResponse>(queryKey);
      queryClient.setQueryData<WorkRatingResponse>(queryKey, {
        rating: data.rating,
        annictRating: null,
      });
      return { previous };
    },
    onError: (error, data, context) => {
      rollbackIfUnchanged(queryClient, queryKey, data.rating, context, error);
    },
    onSettled: () => invalidateWhenLast(queryClient, queryKey),
  });
}

export function useDeleteWorkRating(annictWorkId: number) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const queryKey =
    userId != null
      ? workRatingQueries.detail.key(userId, annictWorkId)
      : workRatingQueries.all;

  return useMutation({
    scope: { id: WORK_RATING_WRITE_SCOPE },
    mutationFn: async () => {
      const res = await apiClient.me["work-ratings"][":annictWorkId"].$delete(
        { param: { annictWorkId: String(annictWorkId) } },
        { fetch: apiFetch({ errorMessage: "評価の解除に失敗しました" }) },
      );
      const ct = res.headers.get("content-type") ?? "";
      return ct.includes("application/json") ? res.json() : null;
    },
    onMutate: async (): Promise<RatingMutationContext> => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<WorkRatingResponse>(queryKey);
      queryClient.setQueryData<WorkRatingResponse>(queryKey, (old) =>
        old ? { rating: null, annictRating: old.annictRating } : old,
      );
      return { previous };
    },
    onError: (error, _vars, context) => {
      rollbackIfUnchanged(queryClient, queryKey, null, context, error);
    },
    onSettled: () => invalidateWhenLast(queryClient, queryKey),
  });
}
