import { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, ActivityIndicator } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { webUrl } from "@mobile/lib/webUrl";
import { alert, confirm } from "@mobile/lib/dialog";
import {
  buildWatchHistoryShareUrl,
  useShareWatchHistory,
  useUnshareWatchHistory,
  useWatchHistoryShareStatus,
} from "@mobile/features/watch-history/useWatchHistoryShare";
import { useThemeColors } from "@mobile/lib/theme";

const COPIED_LABEL_MS = 2000;

export function WatchHistoryShareSection({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { data, isLoading } = useWatchHistoryShareStatus();
  const share = useShareWatchHistory();
  const unshare = useUnshareWatchHistory();
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  const shareToken = data?.shareToken ?? null;
  const shareUrl = shareToken
    ? buildWatchHistoryShareUrl(shareToken, webUrl)
    : null;
  const busy = share.isPending || unshare.isPending;

  async function onCreate() {
    try {
      await share.mutateAsync();
    } catch {
      alert(t("作成できませんでした"), t("時間をおいて再度お試しください。"), {
        okLabel: "OK",
      });
    }
  }

  async function onCopy() {
    if (!shareUrl) return;
    try {
      await Clipboard.setStringAsync(shareUrl);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      setCopied(true);
      copiedTimerRef.current = setTimeout(
        () => setCopied(false),
        COPIED_LABEL_MS,
      );
    } catch {
      alert(
        t("コピーできませんでした"),
        t("URL を長押しして選択してください。"),
        {
          okLabel: "OK",
        },
      );
    }
  }

  function onRevoke() {
    confirm(
      t("共有を解除"),
      t("この URL では視聴履歴を読めなくなります。解除しますか？"),
      () => {
        void unshare.mutateAsync().catch(() =>
          alert(
            t("解除できませんでした"),
            t("時間をおいて再度お試しください。"),
            {
              okLabel: "OK",
            },
          ),
        );
      },
      {
        confirmLabel: t("解除"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  }

  if (isLoading) return null;

  return (
    <View
      className={embedded ? undefined : "px-4 pb-3"}
      testID="watch-history-share-section"
    >
      {shareUrl === null ? (
        <TouchableOpacity
          className="items-center rounded-control border border-border bg-surface px-4 py-3"
          onPress={onCreate}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t("AI に渡す URL を作る")}
          testID="watch-history-share-create"
        >
          {busy ? (
            <ActivityIndicator size="small" color={colors.primaryText} />
          ) : (
            <Text className="text-label font-semibold text-primary-text">
              {t("AI に渡す URL を作る")}
            </Text>
          )}
        </TouchableOpacity>
      ) : (
        <View className="rounded-control border border-border bg-surface p-3.5">
          <Text className="mb-1 text-caption text-muted">
            {t("AI に渡す URL（知っている人は誰でも履歴を読めます）")}
          </Text>
          <Text
            className="mb-3 text-caption text-foreground"
            numberOfLines={1}
            testID="watch-history-share-url"
          >
            {shareUrl}
          </Text>
          <View className="flex-row gap-2">
            <TouchableOpacity
              className="flex-1 items-center rounded-control border border-border bg-surface-muted py-2"
              onPress={onCopy}
              accessibilityRole="button"
              accessibilityLabel={t("共有 URL をコピー")}
              testID="watch-history-share-copy"
            >
              <Text className="text-subhead font-semibold text-primary-text">
                {copied ? t("コピーしました") : t("コピー")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              className="flex-1 items-center rounded-control border border-danger-border bg-surface py-2"
              onPress={onRevoke}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t("共有 URL を解除")}
              testID="watch-history-share-revoke"
            >
              <Text className="text-subhead font-medium text-danger">
                {t("解除")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}
