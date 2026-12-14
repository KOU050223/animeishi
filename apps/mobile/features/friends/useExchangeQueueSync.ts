import { useCallback, useEffect } from "react";
import { AppState } from "react-native";
import { useAuth } from "@clerk/expo";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { recordExchangeSuccess } from "@mobile/features/store-review";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { ApiRequestError } from "@mobile/lib/apiError";
import { confirm } from "@mobile/lib/dialog";
import {
  flushExchangeQueue,
  type ExchangeQueueItem,
  type ExchangeSendOutcome,
  type FlushExchangeResult,
} from "@mobile/features/friends/exchangeQueue";
import { invalidateFriendRelatedQueries } from "@mobile/features/friends/useFriends";

const QUEUE_RETRY_INTERVAL_MS = 30_000;

let flushInFlight: Promise<FlushExchangeResult> | null = null;

async function sendExchangeItem(
  item: ExchangeQueueItem,
): Promise<ExchangeSendOutcome> {
  try {
    await apiClient.me.friends.$post(
      {
        json: {
          friendId: item.friendId,
          qrToken: item.qrToken,
          offlineToken: item.offlineToken,
          scannedAt: item.scannedAt,
        },
      },
      {
        fetch: apiFetch({
          errorMessage: "名刺交換の送信に失敗しました",
        }),
      },
    );
    return "sent";
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.code === "qr_exchange_required" || error.status < 500)
    ) {
      return "discard";
    }
    return "retry";
  }
}

export function useExchangeQueueSync() {
  const { isSignedIn, userId } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { t } = useTranslation();

  const flush = useCallback(async (): Promise<FlushExchangeResult> => {
    const empty: FlushExchangeResult = {
      sent: [],
      discarded: [],
      remaining: 0,
    };
    if (!isSignedIn || !userId) return empty;
    if (flushInFlight) return flushInFlight;
    const promise = (async () => {
      const result = await flushExchangeQueue({
        send: sendExchangeItem,
      });
      if (result.sent.length > 0) {
        invalidateFriendRelatedQueries(queryClient, userId);
        void recordExchangeSuccess(result.sent.length);
      }
      if (result.discarded.length > 0) {
        const first = result.discarded[0];
        if (!first) return result;
        const name = first.miniMeishi?.username;
        const message =
          result.discarded.length === 1
            ? name
              ? t(
                  "{{name}}との名刺交換を完了できませんでした。プロフィール画面からフレンド申請を送れます",
                  { name },
                )
              : t(
                  "名刺交換を完了できませんでした。プロフィール画面からフレンド申請を送れます",
                )
            : t("{{count}}件の名刺交換を完了できませんでした", {
                count: result.discarded.length,
              });
        confirm(
          t("名刺を交換できませんでした"),
          message,
          () =>
            router.push({
              pathname: "/user/[uid]",
              params: { uid: first.friendId },
            }),
          {
            confirmLabel: t("プロフィールを見る"),
            cancelLabel: t("閉じる"),
          },
        );
      }
      return result;
    })();
    flushInFlight = promise;
    // catch の無い try/finally は React Compiler が扱えない
    // （BuildHIR::lowerStatement の制限）ため、finally チェーンで掃除する。
    return await promise.finally(() => {
      if (flushInFlight === promise) flushInFlight = null;
    });
  }, [isSignedIn, userId, queryClient, router, t]);

  useEffect(() => {
    if (!isSignedIn || !userId) return;
    void flush();
    const appStateSubscription = AppState.addEventListener(
      "change",
      (state) => {
        if (state === "active") void flush();
      },
    );
    const querySubscription = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "success") {
        void flush();
      }
    });
    const timer = setInterval(() => {
      void flush();
    }, QUEUE_RETRY_INTERVAL_MS);
    return () => {
      appStateSubscription.remove();
      querySubscription();
      clearInterval(timer);
    };
  }, [flush, isSignedIn, userId, queryClient]);
}
