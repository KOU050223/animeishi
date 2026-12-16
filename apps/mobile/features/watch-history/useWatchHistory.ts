import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import type { InferRequestType } from "hono/client";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { useAnnictConnection } from "@mobile/features/annict";
import { workDetailQueryKey } from "@mobile/features/works/useWorkDetail";
import {
  WATCH_HISTORY_QUERY_KEY,
  WATCH_HISTORY_WRITE_SCOPE,
  watchHistoryUserMutationKey,
} from "@mobile/features/watch-history/watchHistoryKey";
import { WATCH_STATUS_LABELS } from "@mobile/features/watch-history/watchStatusLabels";
import { invalidateCommonPoints } from "@mobile/features/users/useCommonPoints";
import { ACHIEVEMENTS_QUERY_KEY } from "@mobile/lib/queries/achievements";
import {
  watchHistoryQueries,
  type WatchHistoriesResponse,
} from "@mobile/lib/queries/watchHistories";

export type { WatchHistoryItem } from "@mobile/lib/queries/watchHistories";

type UpsertRequest = InferRequestType<
  (typeof apiClient.me)["watch-histories"][":annictWorkId"]["$put"]
>["json"];

export { WATCH_HISTORY_QUERY_KEY };

const watchHistoryMutationKey = (
  userId: string | null,
  annictWorkId: number | null,
  action: "upsert" | "delete",
) =>
  [
    ...watchHistoryUserMutationKey(userId),
    annictWorkId ?? "unbound",
    action,
  ] as const;

const watchHistoryQueryKey = (userId: string) =>
  watchHistoryQueries.key(userId);

export interface UpsertWatchHistoryError extends Error {
  rolledBack?: boolean;
}

export { WATCH_STATUS_LABELS };

export function useWatchHistory() {
  const { isSignedIn, userId } = useAuth();
  const { isConnected } = useAnnictConnection();

  return useQuery({
    ...watchHistoryQueries.list.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId && isConnected,
  });
}

export function useUpsertWatchHistory(mutationKeyWorkId?: number | null) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = userId
    ? watchHistoryQueryKey(userId)
    : WATCH_HISTORY_QUERY_KEY;

  return useMutation({
    // 連続保存してもサーバーには操作順で適用される（応答順の入れ替わりで
    // 古い選択が最終状態になるのを防ぐ）。スコープ待ちの間も onMutate は
    // 先に走るため、楽観反映は即時のまま保たれる。
    scope: { id: WATCH_HISTORY_WRITE_SCOPE },
    mutationKey: watchHistoryMutationKey(
      userId ?? null,
      mutationKeyWorkId ?? null,
      "upsert",
    ),
    mutationFn: async ({
      annictWorkId,
      data,
    }: {
      annictWorkId: number;
      data: UpsertRequest;
    }) => {
      const res = await apiClient.me["watch-histories"][":annictWorkId"].$put(
        { param: { annictWorkId: String(annictWorkId) }, json: data },
        {
          fetch: apiFetch({
            annict: true,
            errorMessage: "視聴履歴の更新に失敗しました",
          }),
        },
      );
      return readOkJson(res);
    },
    onMutate: async ({ annictWorkId, data }) => {
      await queryClient.cancelQueries({ queryKey });
      const previousState = queryClient
        .getQueryData<WatchHistoriesResponse>(queryKey)
        ?.find((item) => item.annictWorkId === annictWorkId)?.state;
      queryClient.setQueryData<WatchHistoriesResponse>(queryKey, (old) =>
        old?.map((item) =>
          item.annictWorkId === annictWorkId
            ? { ...item, state: data.state }
            : item,
        ),
      );
      return { previousState, completedAt: 0 };
    },
    onError: (error, { annictWorkId, data }, context) => {
      if (context?.previousState === undefined) return;
      const previousState = context.previousState;
      const rolledBack =
        queryClient
          .getQueryData<WatchHistoriesResponse>(queryKey)
          ?.find((item) => item.annictWorkId === annictWorkId)?.state ===
        data.state;
      if (rolledBack) {
        queryClient.setQueryData<WatchHistoriesResponse>(queryKey, (old) =>
          old?.map((item) =>
            item.annictWorkId === annictWorkId
              ? { ...item, state: previousState }
              : item,
          ),
        );
      }
      if (error instanceof Error) {
        (error as UpsertWatchHistoryError).rolledBack = rolledBack;
      }
    },
    onSuccess: (saved, { annictWorkId }) => {
      queryClient.setQueryData<WatchHistoriesResponse>(queryKey, (old) => {
        if (!old) return old;
        const current = old.find((item) => item.annictWorkId === annictWorkId);
        if (current && current.state !== saved.state) return old;
        return [
          saved,
          ...old.filter((item) => item.annictWorkId !== annictWorkId),
        ];
      });
      invalidateCommonPoints(queryClient);
    },
    onSettled: (_data, _error, { annictWorkId }, context) => {
      if (context) context.completedAt = Date.now();
      // 他の upsert が残っている間は再取得しない。残っている間に refetch
      // するとまだ PUT 未反映のサーバー状態でキャッシュ全体が上書きされ、
      // 別作品の楽観値が一瞬巻き戻る。onSettled は自身の status が
      // pending→settled に遷移する前に呼ばれるため、自分を含めて 1 件
      // 以下なら「自分が最後」として invalidate する。
      const pendingUpserts = queryClient.isMutating({
        predicate: (mutation) =>
          mutation.options.scope?.id === WATCH_HISTORY_WRITE_SCOPE,
      });
      if (pendingUpserts <= 1) {
        void queryClient.invalidateQueries({ queryKey });
        void queryClient.invalidateQueries({
          queryKey: ACHIEVEMENTS_QUERY_KEY,
        });
        if (userId) {
          void queryClient.invalidateQueries({
            queryKey: workDetailQueryKey(userId, annictWorkId),
          });
        }
      }
    },
  });
}

export function useDeleteWatchHistory(mutationKeyWorkId?: number | null) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = userId
    ? watchHistoryQueryKey(userId)
    : WATCH_HISTORY_QUERY_KEY;

  return useMutation({
    scope: { id: WATCH_HISTORY_WRITE_SCOPE },
    mutationKey: watchHistoryMutationKey(
      userId ?? null,
      mutationKeyWorkId ?? null,
      "delete",
    ),
    mutationFn: async (annictWorkId: number) => {
      const res = await apiClient.me["watch-histories"][
        ":annictWorkId"
      ].$delete(
        { param: { annictWorkId: String(annictWorkId) } },
        {
          fetch: apiFetch({
            annict: true,
            errorMessage: "視聴履歴の削除に失敗しました",
          }),
        },
      );
      const ct = res.headers.get("content-type") ?? "";
      return ct.includes("application/json") ? res.json() : null;
    },
    onMutate: async (annictWorkId) => {
      await queryClient.cancelQueries({ queryKey });
      const old = queryClient.getQueryData<WatchHistoriesResponse>(queryKey);
      const index =
        old?.findIndex((item) => item.annictWorkId === annictWorkId) ?? -1;
      const previousItem = index >= 0 ? old?.[index] : undefined;
      if (previousItem) {
        queryClient.setQueryData<WatchHistoriesResponse>(queryKey, (cur) =>
          cur?.filter((item) => item.annictWorkId !== annictWorkId),
        );
      }
      return { previousItem, index, completedAt: 0 };
    },
    onError: (error, annictWorkId, context) => {
      const stillMissing = !queryClient
        .getQueryData<WatchHistoriesResponse>(queryKey)
        ?.some((item) => item.annictWorkId === annictWorkId);
      const previousItem = context?.previousItem;
      if (previousItem && stillMissing) {
        queryClient.setQueryData<WatchHistoriesResponse>(queryKey, (old) => {
          if (!old) return old;
          const next = [...old];
          next.splice(Math.min(context.index, next.length), 0, previousItem);
          return next;
        });
      }
      if (error instanceof Error) {
        (error as UpsertWatchHistoryError).rolledBack = stillMissing;
      }
    },
    onSuccess: () => invalidateCommonPoints(queryClient),
    onSettled: (_data, _error, annictWorkId, context) => {
      if (context) context.completedAt = Date.now();
      const pendingWrites = queryClient.isMutating({
        predicate: (mutation) =>
          mutation.options.scope?.id === WATCH_HISTORY_WRITE_SCOPE,
      });
      if (pendingWrites <= 1) {
        void queryClient.invalidateQueries({ queryKey });
        void queryClient.invalidateQueries({
          queryKey: ACHIEVEMENTS_QUERY_KEY,
        });
        if (userId) {
          void queryClient.invalidateQueries({
            queryKey: workDetailQueryKey(userId, annictWorkId),
          });
        }
      }
    },
  });
}
