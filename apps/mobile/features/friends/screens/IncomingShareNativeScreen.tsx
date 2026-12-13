import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useIncomingShare } from "expo-sharing";
import { useTranslation } from "react-i18next";

import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { extractUserIdFromSharedText } from "@mobile/features/friends/incomingShare/extractUserId";
import { scanQrFromImage } from "@mobile/features/friends/incomingShare";
import { useThemeColors } from "@mobile/lib/theme";

export function IncomingShareNativeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const {
    sharedPayloads,
    resolvedSharedPayloads,
    isResolving,
    error,
    clearSharedPayloads,
  } = useIncomingShare();
  const [scanFailed, setScanFailed] = useState(false);
  const handledKeyRef = useRef<string | null>(null);

  const textUserId =
    sharedPayloads
      .filter((p) => p.shareType === "text" || p.shareType === "url")
      .map((p) => extractUserIdFromSharedText(p.value))
      .find(Boolean) ?? null;
  const imagePayload = sharedPayloads.find((p) => p.shareType === "image");
  const imageUri =
    resolvedSharedPayloads.find(
      (p) => p.contentType === "image" && p.contentUri,
    )?.contentUri ?? imagePayload?.value;

  const failed =
    !!error ||
    scanFailed ||
    (sharedPayloads.length === 0 && !isResolving) ||
    (sharedPayloads.length > 0 && !textUserId && !imageUri && !isResolving);

  useEffect(() => {
    if (sharedPayloads.length === 0) return;

    const key = sharedPayloads
      .map((p) => `${p.shareType}|${p.value}`)
      .join("\n");
    if (handledKeyRef.current === key) return;
    setScanFailed(false);

    if (textUserId) {
      handledKeyRef.current = key;
      clearSharedPayloads();
      router.replace({ pathname: "/user/[uid]", params: { uid: textUserId } });
      return;
    }

    // 画像 URI の解決が終わってからスキャンする。未解決の生 value は
    // スキャンに失敗しやすいので isResolving 中は待ち、解決後の
    // contentUri を優先する（失敗判定は描画側の導出が担う）
    if (isResolving || !imageUri) return;

    handledKeyRef.current = key;
    let cancelled = false;
    let completed = false;
    void (async () => {
      try {
        const codes = await scanQrFromImage(imageUri);
        if (cancelled) return;
        completed = true;
        const userId =
          codes
            .map((code) => extractUserIdFromSharedText(code))
            .find(Boolean) ?? null;
        clearSharedPayloads();
        if (userId) {
          router.replace({ pathname: "/user/[uid]", params: { uid: userId } });
        } else {
          setScanFailed(true);
        }
      } catch {
        if (cancelled) return;
        completed = true;
        clearSharedPayloads();
        setScanFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      // スキャン未完了でキャンセルされた場合は処理済み印を戻し、
      // 解決完了後の再レンダーで同じ共有をスキャンし直せるようにする
      // （実機では初回 isResolving=false で生 URI のスキャンが始まり、
      // 直後の refresh でキャンセルされる）
      if (!completed) handledKeyRef.current = null;
    };
  }, [
    sharedPayloads,
    imageUri,
    textUserId,
    isResolving,
    clearSharedPayloads,
    router,
  ]);

  const handleClose = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/");
  };

  if (failed) {
    return (
      <SafeAreaView
        className="flex-1 bg-white dark:bg-slate-900"
        edges={["top", "bottom"]}
      >
        <View className="flex-1 items-center justify-center px-6">
          <Text className="text-lg font-bold text-foreground text-center">
            {t("名刺を開けませんでした")}
          </Text>
          <Text className="mt-2 text-sm text-muted text-center">
            {t("Animeishi の名刺 URL か、名刺 QR の画像を共有してください")}
          </Text>
          <TouchableOpacity
            className="mt-6 rounded-lg bg-purple-600 px-6 py-3"
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel={t("閉じる")}
            testID="incoming-share-close-button"
          >
            <Text className="text-base font-semibold text-white">
              {t("閉じる")}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View className="flex-1 items-center justify-center bg-white dark:bg-slate-900">
      <ActivityIndicator
        size="large"
        color={colors.primaryText}
        accessibilityLabel={t("名刺を開いています…")}
      />
      <Text className="mt-4 text-sm text-muted">
        {t("名刺を開いています…")}
      </Text>
    </View>
  );
}
