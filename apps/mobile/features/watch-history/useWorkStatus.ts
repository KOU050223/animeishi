import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/expo";
import { useQueryClient } from "@tanstack/react-query";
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
import type { UpsertWatchHistoryError } from "@mobile/features/watch-history/useWatchHistory";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";
import { WATCH_STATUS_LABELS } from "@mobile/features/watch-history/watchStatusLabels";
import { alert } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { trackEventAttributes } from "@animeishi/observability";

export type SaveFeedbackState = "saving" | "saved" | "error";

function normalizeWatchState(
  state: string | null | undefined,
): WatchState | null {
  return state && state in WATCH_STATUS_LABELS ? (state as WatchState) : null;
}

export function useWorkStatus({
  workId,
  serverState,
  serverStateKnown = true,
  onTokenError,
}: {
  workId: number | null;
  serverState: string | null | undefined;
  serverStateKnown?: boolean;
  onTokenError: (error: unknown) => boolean;
}) {
  const queryClient = useQueryClient();
  const { userId } = useAuth();
  const { t } = useTranslation();
  const upsert = useUpsertWatchHistory();
  const remove = useDeleteWatchHistory();
  const promptAnnictTokenError = onTokenError;
  const [optimistic, setOptimistic] = useState<{
    workId: number;
    state: WatchState | null;
    saveSettled: boolean;
    serverStateAtStart: WatchState | null;
  } | null>(null);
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
  const hasOptimistic = workId != null && optimistic?.workId === workId;
  const currentState = hasOptimistic
    ? (optimistic?.state ?? null)
    : normalizedServerState;
  const currentStateKnown =
    workId != null && (hasOptimistic || serverStateKnown);

  if (
    workId != null &&
    optimistic?.workId === workId &&
    serverStateKnown &&
    (normalizedServerState === optimistic.state ||
      (optimistic.saveSettled &&
        normalizedServerState !== optimistic.serverStateAtStart))
  ) {
    setOptimistic(null);
  }

  const detailQueryKey =
    userId && workId != null
      ? workDetailQueryKey(userId, workId)
      : WORK_DETAIL_QUERY_KEY;

  function applyStatus(next: WatchState | null) {
    if (workId == null) return;
    const session = statusSession.revision;
    const isLatest = beginStatusSave();
    setStatusFeedback({ workId, session, state: "saving" });
    setOptimistic({
      workId,
      state: next,
      saveSettled: false,
      serverStateAtStart: normalizedServerState,
    });
    const request =
      next === null
        ? remove.mutateAsync(workId)
        : upsert.mutateAsync({
            annictWorkId: workId,
            data: { state: next },
          });
    void request
      .then(() => {
        setOptimistic((current) =>
          current?.workId === workId && current.state === next
            ? { ...current, saveSettled: true }
            : current,
        );
        if (isLatest()) {
          setStatusFeedback({ workId, session, state: "saved" });
        }
      })
      .catch((e: unknown) => {
        if (isLatest()) {
          setStatusFeedback({ workId, session, state: "error" });
          setOptimistic(null);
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
    isSaving: upsert.isPending || remove.isPending,
    feedback:
      workId != null &&
      statusFeedback?.workId === workId &&
      statusFeedback.session === statusSession.revision
        ? statusFeedback.state
        : null,
    changeStatus,
    selectStatus,
    handleEpisodesRecorded,
  };
}
