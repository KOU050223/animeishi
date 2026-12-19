import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/expo";
import { useMutationState, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useLatestOperation } from "@mobile/lib/useLatestOperation";
import {
  WORK_DETAIL_QUERY_KEY,
  workDetailQueryKey,
} from "@mobile/features/works/useWorkDetail";
import {
  useDeleteWatchHistory,
  useUpsertWatchHistory,
} from "@mobile/features/watch-history/useWatchHistory";
import { watchHistoryUserMutationKey } from "@mobile/features/watch-history/watchHistoryKey";
import type { UpsertWatchHistoryError } from "@mobile/features/watch-history/useWatchHistory";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";
import { WATCH_STATUS_LABELS } from "@mobile/features/watch-history/watchStatusLabels";
import { alert } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { trackEventAttributes } from "@animeishi/observability";

export type SaveFeedbackState = "saving" | "saved" | "error";

type MutationStatus = "pending" | "success" | "error" | "idle";

type WorkStatusMutation = {
  mutationId: number;
  targetState: WatchState | null;
  serverStateAtStart: WatchState | null;
  status: MutationStatus;
  completedAt: number;
};

function normalizeWatchState(
  state: string | null | undefined,
): WatchState | null {
  return state && state in WATCH_STATUS_LABELS ? (state as WatchState) : null;
}

function mutationWorkId(variables: unknown): number | null {
  if (typeof variables === "number") return variables;
  if (typeof variables !== "object" || variables === null) return null;
  const annictWorkId = (variables as { annictWorkId?: unknown }).annictWorkId;
  return typeof annictWorkId === "number" ? annictWorkId : null;
}

function mutationTargetState(
  variables: unknown,
): WatchState | null | undefined {
  if (typeof variables === "number") return null;
  if (typeof variables !== "object" || variables === null) return undefined;
  const data = (variables as { data?: { state?: string | null } }).data;
  return normalizeWatchState(data?.state);
}

function mutationServerStateAtStart(context: unknown): WatchState | null {
  if (typeof context !== "object" || context === null) return null;
  if ("previousState" in context) {
    return normalizeWatchState(
      (context as { previousState?: string | null }).previousState,
    );
  }
  if ("previousItem" in context) {
    return normalizeWatchState(
      (context as { previousItem?: { state?: string | null } }).previousItem
        ?.state,
    );
  }
  return null;
}

function mutationCompletedAt(context: unknown): number {
  if (typeof context !== "object" || context === null) return 0;
  const completedAt = (context as { completedAt?: unknown }).completedAt;
  return typeof completedAt === "number" ? completedAt : 0;
}

function readWorkStatusMutation(mutation: {
  mutationId: number;
  state: {
    context: unknown;
    status: MutationStatus;
    variables: unknown;
  };
}): WorkStatusMutation | null {
  const targetState = mutationTargetState(mutation.state.variables);
  if (targetState === undefined) return null;
  return {
    mutationId: mutation.mutationId,
    targetState,
    serverStateAtStart: mutationServerStateAtStart(mutation.state.context),
    status: mutation.state.status,
    completedAt: mutationCompletedAt(mutation.state.context),
  };
}

function resolveWorkStatusMutations({
  workId,
  workMutations,
  serverStateKnown,
  serverStateUpdatedAt,
  normalizedServerState,
}: {
  workId: number | null;
  workMutations: WorkStatusMutation[];
  serverStateKnown: boolean;
  serverStateUpdatedAt: number;
  normalizedServerState: WatchState | null;
}) {
  const isSaving = workMutations.some(
    (mutation) => mutation.status === "pending",
  );
  const latestMutation = [...workMutations]
    .sort((a, b) => a.mutationId - b.mutationId)
    .at(-1);
  // 楽観反映もクエリの dataUpdatedAt を進めるので、mutation の完了と
  // 同時刻の値はサーバー確認済みとみなさない。
  const mutationConfirmed =
    latestMutation?.status === "success" &&
    serverStateKnown &&
    latestMutation.completedAt > 0 &&
    serverStateUpdatedAt > latestMutation.completedAt;
  const useMutationValue =
    latestMutation != null &&
    latestMutation.status !== "error" &&
    !mutationConfirmed &&
    (latestMutation.status === "pending" ||
      !serverStateKnown ||
      normalizedServerState === latestMutation.serverStateAtStart);
  const currentState = useMutationValue
    ? latestMutation.targetState
    : normalizedServerState;
  return {
    isSaving,
    currentState,
    currentStateKnown: workId != null && (useMutationValue || serverStateKnown),
  };
}

function resolveStatusFeedback({
  workId,
  statusFeedback,
  revision,
  isSaving,
}: {
  workId: number | null;
  statusFeedback: {
    workId: number;
    session: number;
    state: SaveFeedbackState;
  } | null;
  revision: number;
  isSaving: boolean;
}): SaveFeedbackState | null {
  const feedback =
    workId != null &&
    statusFeedback?.workId === workId &&
    statusFeedback.session === revision
      ? statusFeedback.state
      : null;
  return feedback ?? (isSaving ? "saving" : null);
}

export function useWorkStatus({
  workId,
  serverState,
  serverStateKnown = true,
  serverStateUpdatedAt,
  onTokenError,
}: {
  workId: number | null;
  serverState: string | null | undefined;
  serverStateKnown?: boolean;
  serverStateUpdatedAt: number;
  onTokenError: (error: unknown) => boolean;
}) {
  const queryClient = useQueryClient();
  const { userId } = useAuth();
  const { t } = useTranslation();
  const upsert = useUpsertWatchHistory(workId);
  const remove = useDeleteWatchHistory(workId);
  const promptAnnictTokenError = onTokenError;
  const [statusFeedback, setStatusFeedback] = useState<{
    workId: number;
    session: number;
    state: SaveFeedbackState;
  } | null>(null);
  const [statusSession, setStatusSession] = useState({
    workId,
    revision: 0,
  });
  if (statusSession.workId !== workId) {
    setStatusSession({
      workId,
      revision: statusSession.revision + 1,
    });
  }
  const beginStatusSave = useLatestOperation();
  const normalizedServerState = normalizeWatchState(serverState);
  const workMutations = useMutationState({
    filters: {
      mutationKey: watchHistoryUserMutationKey(userId ?? null),
      predicate: (mutation) =>
        workId != null && mutationWorkId(mutation.state.variables) === workId,
    },
    select: readWorkStatusMutation,
  }).filter((mutation): mutation is WorkStatusMutation => mutation != null);
  const { isSaving, currentState, currentStateKnown } =
    resolveWorkStatusMutations({
      workId,
      workMutations,
      serverStateKnown,
      serverStateUpdatedAt,
      normalizedServerState,
    });

  const detailQueryKey =
    userId && workId != null
      ? workDetailQueryKey(userId, workId)
      : WORK_DETAIL_QUERY_KEY;

  function applyStatus(next: WatchState | null) {
    if (workId == null) return;
    const session = statusSession.revision;
    const isLatest = beginStatusSave();
    setStatusFeedback({ workId, session, state: "saving" });
    const request =
      next === null
        ? remove.mutateAsync(workId)
        : upsert.mutateAsync({
            annictWorkId: workId,
            data: { state: next },
          });
    void request
      .then(() => {
        if (isLatest()) {
          setStatusFeedback({ workId, session, state: "saved" });
        }
      })
      .catch((e: unknown) => {
        if (isLatest()) {
          setStatusFeedback({ workId, session, state: "error" });
        }
        if (promptAnnictTokenError(e)) return;
        const rolledBack = (e as UpsertWatchHistoryError).rolledBack === true;
        alert(
          t("更新できませんでした"),
          rolledBack
            ? t("視聴ステータスを更新できませんでした。元の状態に戻しました。")
            : t("一部の更新に失敗しました。"),
          { okLabel: t("OK") },
        );
      })
      .finally(() => {
        // 履歴一覧の再取得は mutation 側が他の保留中書き込みを見て行う。
        // ここで無条件に invalidation すると、未送信の別作品の楽観値を
        // 古い取得結果で上書きすることがある。
        void queryClient.invalidateQueries({ queryKey: detailQueryKey });
      });
  }

  function changeStatus(next: WatchState | null) {
    if (currentStateKnown && next === currentState) return;
    trackEvent(
      "watch_status_change",
      trackEventAttributes({
        from: currentState ?? "NO_STATE",
        to: next ?? "NO_STATE",
      }),
    );
    applyStatus(next);
  }

  function selectStatus(state: WatchState) {
    changeStatus(state === currentState ? null : state);
  }

  const latestStatus = useRef<{
    workId: number | null;
    stateKnown: boolean;
    state: WatchState | null;
    apply: (next: WatchState | null) => void;
  }>({ workId: null, stateKnown: false, state: null, apply: () => {} });
  useEffect(() => {
    latestStatus.current = {
      workId,
      stateKnown: currentStateKnown,
      state: currentState,
      apply: applyStatus,
    };
  });

  function handleEpisodesRecorded(annictWorkId: number, allWatched: boolean) {
    const {
      workId: currentWorkId,
      stateKnown,
      state,
      apply,
    } = latestStatus.current;
    if (currentWorkId !== annictWorkId || !stateKnown) return;
    if (allWatched) {
      if (state === null || state === "WATCHING") apply("WATCHED");
    } else if (state === null) {
      apply("WATCHING");
    }
  }

  return {
    currentState,
    currentStateKnown,
    isSaving,
    feedback: resolveStatusFeedback({
      workId,
      statusFeedback,
      revision: statusSession.revision,
      isSaving,
    }),
    changeStatus,
    selectStatus,
    handleEpisodesRecorded,
  };
}
