import { useMemo, useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryKey,
} from "@tanstack/react-query";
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
import { dedupeWorksById } from "@mobile/lib/queries/works";
import {
  watchHistoryQueries,
  type WatchHistoryIndexItem,
  type WatchHistoryIndexResponse,
  type WatchHistoryItem,
  type WatchHistoryPageResponse,
  type WatchHistoryPagesParams,
  type WatchHistorySummaryResponse,
} from "@mobile/lib/queries/watchHistories";

export type {
  WatchHistoryIndexItem,
  WatchHistoryIndexResponse,
  WatchHistoryItem,
  WatchHistoryPageResponse,
  WatchHistoryPagesParams,
  WatchHistorySummaryResponse,
};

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

export interface UpsertWatchHistoryError extends Error {
  rolledBack?: boolean;
}

export { WATCH_STATUS_LABELS };

export function useWatchHistoryIndex() {
  const { isSignedIn, userId } = useAuth();
  const { isConnected } = useAnnictConnection();

  return useQuery({
    ...watchHistoryQueries.index.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId && isConnected,
  });
}

export function useWatchHistoryPages(
  params: WatchHistoryPagesParams & { enabled?: boolean | undefined } = {},
) {
  const { isSignedIn, userId } = useAuth();
  const { isConnected } = useAnnictConnection();
  const { enabled = true, ...pageParams } = params;

  const query = useInfiniteQuery({
    ...watchHistoryQueries.pages.query({
      userId: userId ?? null,
      ...pageParams,
    }),
    enabled: !!isSignedIn && !!userId && isConnected && enabled,
  });

  const items = useMemo(() => {
    if (!query.data) return [];
    return dedupeWorksById(query.data.pages.flatMap((page) => page.items));
  }, [query.data]);

  const firstPage = query.data?.pages[0];

  return {
    ...query,
    items,
    totalCount: firstPage?.totalCount ?? 0,
    allCount: firstPage?.allCount ?? 0,
    hasData: query.data !== undefined,
  };
}

export function useWatchHistorySummary(options?: {
  enabled?: boolean | undefined;
}) {
  const { isSignedIn, userId } = useAuth();
  const { isConnected } = useAnnictConnection();
  const [{ year, tzOffsetMinutes }] = useState(() => {
    const now = new Date();
    return {
      year: now.getFullYear(),
      tzOffsetMinutes: now.getTimezoneOffset(),
    };
  });

  return useQuery({
    ...watchHistoryQueries.summary.query({
      userId: userId ?? null,
      year,
      tzOffsetMinutes,
    }),
    enabled:
      !!isSignedIn && !!userId && isConnected && (options?.enabled ?? true),
  });
}

function findStateInPages(
  pagesEntries: [
    QueryKey,
    InfiniteData<WatchHistoryPageResponse> | undefined,
  ][],
  annictWorkId: number,
): WatchHistoryItem["state"] | undefined {
  for (const [, data] of pagesEntries) {
    if (!data) continue;
    for (const page of data.pages) {
      const hit = page.items.find((item) => item.annictWorkId === annictWorkId);
      if (hit) return hit.state;
    }
  }
  return undefined;
}

function updateStateInInfiniteData(
  data: InfiniteData<WatchHistoryPageResponse> | undefined,
  annictWorkId: number,
  nextState: WatchHistoryItem["state"],
  onlyIfCurrentState?: WatchHistoryItem["state"],
): InfiniteData<WatchHistoryPageResponse> | undefined {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    let pageChanged = false;
    const items = page.items.map((item) => {
      if (item.annictWorkId !== annictWorkId) return item;
      if (onlyIfCurrentState !== undefined && item.state !== onlyIfCurrentState)
        return item;
      if (item.state === nextState) return item;
      pageChanged = true;
      changed = true;
      return { ...item, state: nextState };
    });
    return pageChanged ? { ...page, items } : page;
  });
  return changed ? { ...data, pages } : data;
}

function replaceItemInInfiniteData(
  data: InfiniteData<WatchHistoryPageResponse> | undefined,
  saved: WatchHistoryItem,
): InfiniteData<WatchHistoryPageResponse> | undefined {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    let pageChanged = false;
    const items = page.items.map((item) => {
      if (item.annictWorkId !== saved.annictWorkId) return item;
      if (item.state !== saved.state) return item;
      pageChanged = true;
      changed = true;
      return saved;
    });
    return pageChanged ? { ...page, items } : page;
  });
  return changed ? { ...data, pages } : data;
}

function removeItemFromInfiniteData(
  data: InfiniteData<WatchHistoryPageResponse> | undefined,
  annictWorkId: number,
): InfiniteData<WatchHistoryPageResponse> | undefined {
  if (!data) return data;
  let removed = false;
  const pages = data.pages.map((page) => {
    const nextItems = page.items.filter(
      (item) => item.annictWorkId !== annictWorkId,
    );
    if (nextItems.length !== page.items.length) {
      removed = true;
      return { ...page, items: nextItems };
    }
    return page;
  });
  if (!removed) return data;
  return {
    ...data,
    pages: pages.map((page) => ({
      ...page,
      totalCount: Math.max(0, page.totalCount - 1),
      allCount: Math.max(0, page.allCount - 1),
    })),
  };
}

export function useUpsertWatchHistory(mutationKeyWorkId?: number | null) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const indexKey = userId
    ? watchHistoryQueries.index.key(userId)
    : watchHistoryQueries.index.all;
  const pagesAllKey = userId
    ? watchHistoryQueries.pages.userAll(userId)
    : watchHistoryQueries.pages.all;
  const summaryAllKey = userId
    ? watchHistoryQueries.summary.userAll(userId)
    : watchHistoryQueries.summary.all;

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
      await Promise.all([
        queryClient.cancelQueries({ queryKey: indexKey }),
        queryClient.cancelQueries({ queryKey: pagesAllKey }),
      ]);
      const indexData =
        queryClient.getQueryData<WatchHistoryIndexResponse>(indexKey);
      const previousFromIndex = indexData?.items.find(
        (item) => item.annictWorkId === annictWorkId,
      )?.state;
      const previousFromPages =
        previousFromIndex === undefined
          ? findStateInPages(
              queryClient.getQueriesData<
                InfiniteData<WatchHistoryPageResponse>
              >({
                queryKey: pagesAllKey,
              }),
              annictWorkId,
            )
          : undefined;
      const previousState = previousFromIndex ?? previousFromPages;

      queryClient.setQueryData<WatchHistoryIndexResponse>(indexKey, (old) =>
        old
          ? {
              ...old,
              items: old.items.map((item) =>
                item.annictWorkId === annictWorkId
                  ? { ...item, state: data.state }
                  : item,
              ),
            }
          : old,
      );
      queryClient.setQueriesData<InfiniteData<WatchHistoryPageResponse>>(
        { queryKey: pagesAllKey },
        (old) => updateStateInInfiniteData(old, annictWorkId, data.state),
      );
      return { previousState, completedAt: 0 };
    },
    onError: (error, { annictWorkId, data }, context) => {
      if (context?.previousState === undefined) return;
      const previousState = context.previousState;
      const currentInIndex = queryClient
        .getQueryData<WatchHistoryIndexResponse>(indexKey)
        ?.items.find((item) => item.annictWorkId === annictWorkId)?.state;
      const currentInPages = findStateInPages(
        queryClient.getQueriesData<InfiniteData<WatchHistoryPageResponse>>({
          queryKey: pagesAllKey,
        }),
        annictWorkId,
      );
      const rolledBack =
        currentInIndex === data.state ||
        (currentInIndex === undefined && currentInPages === data.state);
      if (rolledBack) {
        queryClient.setQueryData<WatchHistoryIndexResponse>(indexKey, (old) =>
          old
            ? {
                ...old,
                items: old.items.map((item) =>
                  item.annictWorkId === annictWorkId &&
                  item.state === data.state
                    ? { ...item, state: previousState }
                    : item,
                ),
              }
            : old,
        );
        queryClient.setQueriesData<InfiniteData<WatchHistoryPageResponse>>(
          { queryKey: pagesAllKey },
          (old) =>
            updateStateInInfiniteData(
              old,
              annictWorkId,
              previousState,
              data.state,
            ),
        );
      }
      if (error instanceof Error) {
        (error as UpsertWatchHistoryError).rolledBack = rolledBack;
      }
    },
    onSuccess: (saved, { annictWorkId }) => {
      queryClient.setQueryData<WatchHistoryIndexResponse>(indexKey, (old) => {
        if (!old) return old;
        const current = old.items.find(
          (item) => item.annictWorkId === annictWorkId,
        );
        if (current && current.state !== saved.state) return old;
        return {
          ...old,
          items: [
            { annictWorkId: saved.annictWorkId, state: saved.state },
            ...old.items.filter((item) => item.annictWorkId !== annictWorkId),
          ],
        };
      });
      queryClient.setQueriesData<InfiniteData<WatchHistoryPageResponse>>(
        { queryKey: pagesAllKey },
        (old) => replaceItemInInfiniteData(old, saved),
      );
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
        void queryClient.invalidateQueries({ queryKey: indexKey });
        void queryClient.invalidateQueries({ queryKey: pagesAllKey });
        void queryClient.invalidateQueries({ queryKey: summaryAllKey });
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
  const indexKey = userId
    ? watchHistoryQueries.index.key(userId)
    : watchHistoryQueries.index.all;
  const pagesAllKey = userId
    ? watchHistoryQueries.pages.userAll(userId)
    : watchHistoryQueries.pages.all;
  const summaryAllKey = userId
    ? watchHistoryQueries.summary.userAll(userId)
    : watchHistoryQueries.summary.all;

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
      await Promise.all([
        queryClient.cancelQueries({ queryKey: indexKey }),
        queryClient.cancelQueries({ queryKey: pagesAllKey }),
      ]);
      const oldIndex =
        queryClient.getQueryData<WatchHistoryIndexResponse>(indexKey);
      const index =
        oldIndex?.items.findIndex(
          (item) => item.annictWorkId === annictWorkId,
        ) ?? -1;
      const previousItem = index >= 0 ? oldIndex?.items[index] : undefined;
      if (previousItem) {
        queryClient.setQueryData<WatchHistoryIndexResponse>(indexKey, (cur) =>
          cur
            ? {
                ...cur,
                items: cur.items.filter(
                  (item) => item.annictWorkId !== annictWorkId,
                ),
              }
            : cur,
        );
      }

      const previousPages = queryClient.getQueriesData<
        InfiniteData<WatchHistoryPageResponse>
      >({
        queryKey: pagesAllKey,
      });
      const previousStateFromPages =
        previousItem?.state ?? findStateInPages(previousPages, annictWorkId);

      queryClient.setQueriesData<InfiniteData<WatchHistoryPageResponse>>(
        { queryKey: pagesAllKey },
        (cur) => removeItemFromInfiniteData(cur, annictWorkId),
      );

      return {
        previousItem:
          previousItem ??
          (previousStateFromPages
            ? { annictWorkId, state: previousStateFromPages }
            : undefined),
        index,
        previousPages,
        completedAt: 0,
      };
    },
    onError: (error, annictWorkId, context) => {
      const indexData =
        queryClient.getQueryData<WatchHistoryIndexResponse>(indexKey);
      const stillMissingInIndex = !indexData?.items.some(
        (item) => item.annictWorkId === annictWorkId,
      );
      const stillMissingInPages =
        findStateInPages(
          queryClient.getQueriesData<InfiniteData<WatchHistoryPageResponse>>({
            queryKey: pagesAllKey,
          }),
          annictWorkId,
        ) === undefined;
      const stillMissing =
        indexData !== undefined ? stillMissingInIndex : stillMissingInPages;
      const previousItem = context?.previousItem;
      if (previousItem && stillMissing) {
        if (context && context.index >= 0) {
          queryClient.setQueryData<WatchHistoryIndexResponse>(
            indexKey,
            (old) => {
              if (!old) return old;
              const next = [...old.items];
              next.splice(
                Math.min(context.index, next.length),
                0,
                previousItem,
              );
              return { ...old, items: next };
            },
          );
        }
        for (const [key, snapshot] of context?.previousPages ?? []) {
          if (snapshot) {
            queryClient.setQueryData(key, snapshot);
          }
        }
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
        void queryClient.invalidateQueries({ queryKey: indexKey });
        void queryClient.invalidateQueries({ queryKey: pagesAllKey });
        void queryClient.invalidateQueries({ queryKey: summaryAllKey });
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
