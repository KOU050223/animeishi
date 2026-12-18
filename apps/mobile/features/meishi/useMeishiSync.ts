import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { alert, confirm } from "@mobile/lib/dialog";
import {
  resolveCardConflictWithOverwrite,
  resolveCardConflictWithServer,
  syncMeishiLibrary,
  type MeishiSyncConflict,
} from "./sync";

function promptSyncConflict(
  conflict: MeishiSyncConflict,
  t: TFunction,
  showingConflictRef: { current: boolean },
): void {
  if (showingConflictRef.current) return;
  showingConflictRef.current = true;
  const message = conflict.serverCard
    ? t(
        "「{{name}}」は別の端末で更新されています。この端末の内容で上書きしますか？",
        { name: conflict.cardName },
      )
    : t(
        "「{{name}}」は別の端末で削除されています。この端末の内容で保存し直しますか？",
        { name: conflict.cardName },
      );
  confirm(
    t("名刺が別の端末で更新されています"),
    message,
    () => {
      showingConflictRef.current = false;
      void resolveCardConflictWithOverwrite(
        conflict.cardId,
        conflict.serverCard,
      ).then((outcome) => {
        if (outcome.status === "conflict") {
          promptSyncConflict(
            {
              ...conflict,
              serverCard: outcome.serverCard,
            },
            t,
            showingConflictRef,
          );
        } else if (outcome.status === "limit_exceeded") {
          alert(
            t("名刺を保存できませんでした"),
            t("名刺は最大 20 枚まで作成できます"),
            { okLabel: "OK" },
          );
        }
      });
    },
    {
      confirmLabel: t("上書きする"),
      cancelLabel: t("最新を読み込む"),
      onCancel: () => {
        showingConflictRef.current = false;
        void resolveCardConflictWithServer(
          conflict.cardId,
          conflict.serverCard,
        );
      },
    },
  );
}

export function useMeishiSync(): void {
  const { isSignedIn, userId } = useAuth();
  const { t } = useTranslation();
  const showingConflictRef = useRef(false);

  const runSync = useCallback(() => {
    if (!isSignedIn || !userId) return;
    void syncMeishiLibrary({
      onConflict: (conflict) =>
        promptSyncConflict(conflict, t, showingConflictRef),
    });
  }, [isSignedIn, userId, t]);

  useEffect(() => {
    if (!isSignedIn || !userId) return;
    runSync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") runSync();
    });
    return () => {
      subscription.remove();
    };
  }, [isSignedIn, userId, runSync]);
}
