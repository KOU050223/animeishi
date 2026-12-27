import { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  FlatList,
  StyleSheet,
  type ViewInstance,
} from "react-native";
import { useAuth } from "@clerk/expo";
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { CameraView } from "expo-camera";
import Ionicons from "@expo/vector-icons/Ionicons";
import QRCode from "react-native-qrcode-svg";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { useQrScanner } from "@mobile/features/friends/useQrScanner";
import { useAddFriend } from "@mobile/features/friends/useFriends";
import { useExchangeQrValue } from "@mobile/features/friends/useExchangeQrValue";
import { nearbyExchange } from "@mobile/features/friends/nearbyExchange";
import { NearbyExchangeView } from "@mobile/features/friends/components/nearby/NearbyExchangeView";
import { ApiRequestError } from "@mobile/lib/apiError";
import { enqueueExchange } from "@mobile/features/friends/exchangeQueue";
import {
  ExchangeResultLayer,
  type ExchangeResult,
} from "@mobile/features/friends/components/ExchangeResultLayer";
import { ScanFallback } from "@mobile/features/friends/components/ScanFallback";
import { MeishiCard } from "@mobile/features/meishi/components/MeishiCard";
import { MeishiSnapshotImage } from "@mobile/features/meishi/components/MeishiSnapshotImage";
import { buildProfileUrl, buildShareProfileUrl } from "@mobile/lib/profileUrl";
import { publicProfileQueries } from "@mobile/lib/queries/publicProfile";
import { shareTierListUrl } from "@mobile/features/tier-lists/share";
import { saveQrImage } from "@mobile/features/friends/qrImage";
import { alert } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { useProfile } from "@mobile/features/me/useProfile";
import { useMeishiLibrary } from "@mobile/features/meishi/useMeishiLibrary";
import { SegmentedControl } from "@mobile/components/ui";

const COPIED_LABEL_MS = 2000;

type Mode = "nearby" | "generate" | "scan";

export function QrSection({
  initialMode,
}: {
  initialMode?: "generate" | "scan" | undefined;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(
    () =>
      initialMode ?? (nearbyExchange.platformAvailable ? "nearby" : "generate"),
  );
  const isFocused = useIsFocused();

  useEffect(() => {
    if (isFocused) {
      trackEvent("qr_exchange_start", undefined, { screen: "qr_exchange" });
    }
  }, [isFocused]);

  return (
    <View className="flex-1 bg-background">
      <SegmentedControl
        items={[
          ...(nearbyExchange.platformAvailable
            ? [
                {
                  label: t("近づける"),
                  active: mode === "nearby",
                  onPress: () => setMode("nearby"),
                  testID: "qr-mode-nearby",
                },
              ]
            : []),
          {
            label: t("マイQR"),
            active: mode === "generate",
            onPress: () => setMode("generate"),
          },
          {
            label: t("スキャン"),
            active: mode === "scan",
            onPress: () => setMode("scan"),
          },
        ]}
      />

      {mode === "nearby" ? (
        <NearbyExchangeView onShowQr={() => setMode("generate")} />
      ) : mode === "generate" ? (
        <GenerateView />
      ) : (
        <ScanView onShowMyQr={() => setMode("generate")} />
      )}
    </View>
  );
}

function GenerateView() {
  const { userId, isSignedIn } = useAuth();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { t } = useTranslation();
  const { qrValue } = useExchangeQrValue();
  const { data: profile } = useProfile();
  const {
    cards: meishiCards,
    defaultCard: meishiDefaultCard,
    reload: reloadMeishi,
  } = useMeishiLibrary();
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const { data: ownPublicProfile, refetch: refetchOwnPublicProfile } = useQuery(
    {
      ...publicProfileQueries.detail.query({
        uid: userId ?? "",
        viewerId: userId,
      }),
      enabled: !!isSignedIn && !!userId,
    },
  );

  // useFocusEffect はコールバックの参照変化で購読し直すため、useCallback を残す。
  useFocusEffect(
    useCallback(() => {
      void reloadMeishi();
      if (isSignedIn && userId) {
        void refetchOwnPublicProfile();
      }
    }, [reloadMeishi, refetchOwnPublicProfile, isSignedIn, userId]),
  );

  useEffect(() => {
    if (isFocused && isSignedIn && userId) {
      trackEvent("meishi_share", undefined, { screen: "qr_exchange" });
    }
  }, [isFocused, isSignedIn, userId]);

  if (!isSignedIn || !userId) {
    return (
      <View className="flex-1 items-center justify-center px-8">
        <Text className="text-muted text-center">
          {t("QR コードを表示するにはサインインしてください")}
        </Text>
      </View>
    );
  }

  const permanentProfileUrl = buildProfileUrl(userId) ?? userId;
  const shareUrl =
    buildShareProfileUrl(userId, profile?.handle) ?? permanentProfileUrl;
  const displayCard =
    meishiCards.find((card) => card.id === selectedCardId) ?? meishiDefaultCard;
  const snapshotUrl =
    displayCard != null && displayCard.id === meishiDefaultCard?.id
      ? (ownPublicProfile?.meishiSnapshotUrl ?? null)
      : null;
  const meishiCardElement = (
    <MeishiCard
      username={profile?.username}
      bio={profile?.bio}
      favoriteQuote={profile?.favoriteQuote}
      profileImageUrl={profile?.profileImageUrl}
      profileUrl={permanentProfileUrl}
      document={displayCard?.document ?? null}
    />
  );

  return (
    <ScrollView
      className="flex-1"
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{
        flexGrow: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 32,
        paddingTop: 16,
        // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
        paddingBottom: 16 + insets.bottom,
      }}
      testID="qr-generate-scroll"
    >
      <View
        className="w-full"
        style={styles.meishiCard}
        testID="qr-meishi-card"
      >
        <MeishiSnapshotImage
          uri={snapshotUrl}
          fallback={meishiCardElement}
          accessibilityLabel={t("渡す名刺")}
          keepFallbackForA11y
          testID="meishi-snapshot"
        />
      </View>
      <Text
        className="mt-2 text-base font-semibold text-foreground"
        testID="qr-owner-username"
      >
        {profile?.username ?? userId}
      </Text>
      <MeishiPicker
        cards={meishiCards}
        selectedId={displayCard?.id}
        defaultId={meishiDefaultCard?.id}
        onSelect={setSelectedCardId}
      />
      {/* QR コードは読み取り精度のため常に白いカードに描画する
          （周囲の quiet zone も白が前提）。dark でも白のままにする。 */}
      <View
        className="mt-6 p-6 bg-white rounded-2xl border border-slate-100"
        style={styles.qrCard}
        testID="qr-code-container"
      >
        <QRCode value={qrValue ?? permanentProfileUrl} size={240} />
      </View>
      {profile?.basicVisibility === "friends" ? (
        <PrivateProfileWarning />
      ) : null}
      <Text className="text-muted text-sm mt-6 text-center">
        {t("この QR コードを相手に読み取ってもらうと")}
        {"\n"}
        {t("名刺を交換できます")}
      </Text>
      <QrShareActions shareUrl={shareUrl} qrValue={permanentProfileUrl} />
    </ScrollView>
  );
}

function MeishiPicker({
  cards,
  selectedId,
  defaultId,
  onSelect,
}: {
  cards: ReturnType<typeof useMeishiLibrary>["cards"];
  selectedId: string | undefined;
  defaultId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (cards.length <= 1) return null;
  return (
    <View className="mt-3 self-stretch" testID="qr-meishi-picker">
      <Text className="mb-1.5 text-xs text-muted">{t("渡す名刺")}</Text>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        data={cards}
        keyExtractor={(card) => card.id}
        renderItem={({ item: card }) => (
          <MeishiPickerChip
            name={card.name}
            active={card.id === selectedId}
            isDefault={card.id === defaultId}
            onPress={() => onSelect(card.id)}
            testID={`qr-meishi-pick-${card.id}`}
          />
        )}
      />
    </View>
  );
}

function MeishiPickerChip({
  name,
  active,
  isDefault,
  onPress,
  testID,
}: {
  name: string;
  active: boolean;
  isDefault: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      className={`rounded-full border px-3 py-1.5 ${
        active
          ? "border-indigo-600 bg-primary"
          : "border-border-strong bg-surface"
      }`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("{{name}}を渡す名刺にする", { name })}
      accessibilityState={{ selected: active }}
      {...selectionAccessibilityProps(active)}
      testID={testID}
    >
      <Text
        className={`text-xs font-medium ${active ? "text-on-primary" : "text-secondary"}`}
      >
        {name}
        {isDefault ? `（${t("既定")}）` : ""}
      </Text>
    </TouchableOpacity>
  );
}

function PrivateProfileWarning() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View
      className="mt-4 flex-row items-center self-stretch rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-800 dark:bg-amber-950"
      accessibilityRole="alert"
      testID="qr-private-warning"
    >
      <Ionicons name="warning-outline" size={16} color="#d97706" />
      <Text className="ml-2 flex-1 text-xs text-amber-800 dark:text-amber-200">
        {t(
          "プロフィールが非公開のため、アプリを持っていない相手には名刺が表示されません",
        )}
      </Text>
      <TouchableOpacity
        className="ml-2 rounded-md border border-amber-300 bg-white px-2.5 py-1.5 dark:border-amber-700 dark:bg-amber-900"
        onPress={() => router.push("/profile-edit")}
        accessibilityRole="button"
        accessibilityLabel={t("公開設定を開く")}
        testID="qr-private-warning-open-settings"
      >
        <Text className="text-xs font-medium text-amber-700 dark:text-amber-300">
          {t("公開設定を開く")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function QrShareActions({
  shareUrl,
  qrValue,
}: {
  shareUrl: string;
  qrValue: string;
}) {
  const { t } = useTranslation();
  const qrSaveCardRef = useRef<ViewInstance>(null);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isSavingImage, setIsSavingImage] = useState(false);

  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  function showCopied() {
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    setCopied(true);
    copiedTimerRef.current = setTimeout(
      () => setCopied(false),
      COPIED_LABEL_MS,
    );
  }

  async function onShareLink() {
    try {
      const result = await shareTierListUrl(shareUrl);
      if (result === "copied") {
        showCopied();
      } else if (result === "blocked") {
        alert(t("共有できませんでした"), shareUrl, { okLabel: "OK" });
      }
    } catch {
      alert(t("共有できませんでした"), t("時間をおいて再度お試しください。"), {
        okLabel: "OK",
      });
    }
  }

  async function onCopyLink() {
    try {
      await Clipboard.setStringAsync(shareUrl);
      showCopied();
    } catch {
      alert(t("コピーできませんでした"), shareUrl, { okLabel: "OK" });
    }
  }

  async function onSaveImage() {
    setIsSavingImage(true);
    try {
      await saveQrImage(qrSaveCardRef, {
        title: t("マイ QR"),
        backgroundColor: "#ffffff",
      });
    } catch {
      alert(
        t("画像の保存に失敗しました"),
        t("時間をおいて再度お試しください。"),
        {
          okLabel: "OK",
        },
      );
    }
    setIsSavingImage(false);
  }

  return (
    <>
      <View className="flex-row gap-2 mt-4 self-stretch">
        <TouchableOpacity
          className="flex-1 bg-primary-soft border border-indigo-200 dark:border-indigo-800 rounded-lg py-2 items-center"
          onPress={() => void onShareLink()}
          accessibilityRole="button"
          accessibilityLabel={t("リンクを共有")}
          testID="qr-share-link"
        >
          <Text className="text-xs text-primary-text font-medium">
            {t("リンクを共有")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          className="flex-1 bg-primary-soft border border-indigo-200 dark:border-indigo-800 rounded-lg py-2 items-center"
          onPress={() => void onCopyLink()}
          accessibilityRole="button"
          accessibilityLabel={t("リンクをコピー")}
          testID="qr-copy-link"
        >
          <Text className="text-xs text-primary-text font-medium">
            {copied ? t("コピーしました") : t("リンクをコピー")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          className="flex-1 bg-primary-soft border border-indigo-200 dark:border-indigo-800 rounded-lg py-2 items-center"
          onPress={() => void onSaveImage()}
          disabled={isSavingImage}
          accessibilityRole="button"
          accessibilityLabel={t("画像で保存")}
          testID="qr-save-image"
        >
          <Text className="text-xs text-primary-text font-medium">
            {isSavingImage ? t("保存中...") : t("画像で保存")}
          </Text>
        </TouchableOpacity>
      </View>
      <View
        ref={qrSaveCardRef}
        collapsable={false}
        accessible={false}
        className="p-6 bg-white rounded-2xl border border-slate-100"
        style={[styles.offscreenCard, styles.qrCard]}
        testID="qr-save-card"
      >
        <QRCode value={qrValue} size={240} testID="qr-code-save" />
      </View>
    </>
  );
}

function ScanView({ onShowMyQr }: { onShowMyQr: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const router = useRouter();
  const addFriend = useAddFriend();

  useEffect(() => {
    if (isFocused) {
      trackEvent("qr_scan_start", undefined, { screen: "qr_exchange" });
    }
  }, [isFocused]);
  const [exchangeResult, setExchangeResult] = useState<ExchangeResult | null>(
    null,
  );
  const [mountError, setMountError] = useState(false);
  const [cameraKey, setCameraKey] = useState(0);

  const {
    permission,
    requestPermission,
    scanned,
    handleBarcodeScanned,
    reset,
  } = useQrScanner({
    onScanned: ({ userId, qrToken, offlineToken, miniMeishi }) => {
      if (!qrToken && !offlineToken) {
        openProfile(userId);
        return;
      }
      addFriend.mutate(
        { friendId: userId, qrToken, offlineToken },
        {
          onSuccess: (result) => {
            setExchangeResult({
              kind: "success",
              uid: userId,
              meetingCount: result.meetingCount,
              recordId: result.recordId,
            });
          },
          onError: (e) => {
            if (!(e instanceof ApiRequestError)) {
              void enqueueExchange({
                friendId: userId,
                qrToken,
                offlineToken,
                miniMeishi,
              })
                .then(() => {
                  setExchangeResult({
                    kind: "queued",
                    uid: userId,
                    miniMeishi,
                  });
                })
                .catch(() => {
                  alert(
                    t("追加できませんでした"),
                    t("フレンド追加に失敗しました"),
                    {
                      okLabel: "OK",
                      onClose: reset,
                    },
                  );
                });
              return;
            }
            if (e.code === "qr_exchange_required") {
              alert(
                t("QR の有効期限が切れています"),
                t("プロフィール画面からフレンド申請を送れます"),
                { okLabel: "OK", onClose: () => openProfile(userId) },
              );
              return;
            }
            alert(t("追加できませんでした"), t("フレンド追加に失敗しました"), {
              okLabel: "OK",
              onClose: reset,
            });
          },
        },
      );
    },
  });

  function openProfile(userId: string) {
    reset();
    router.push({ pathname: "/user/[uid]", params: { uid: userId } });
  }

  const closeExchangeResult = () => {
    setExchangeResult(null);
    reset();
  };

  if (!permission) {
    return (
      <View className="flex-1 items-center justify-center px-8">
        <Text className="text-muted">{t("カメラを準備しています...")}</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return <ScanFallback reason="denied" onRetry={requestPermission} />;
  }
  if (mountError) {
    return (
      <ScanFallback
        reason="error"
        onRetry={() => {
          setMountError(false);
          setCameraKey((k) => k + 1);
        }}
      />
    );
  }

  return (
    <View className="flex-1">
      {isFocused ? (
        <CameraView
          key={cameraKey}
          style={styles.camera}
          facing="back"
          onMountError={() => setMountError(true)}
          onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          testID="qr-camera-view"
        />
      ) : (
        <View className="flex-1 bg-black" />
      )}
      <View
        className="absolute left-0 right-0 items-center"
        style={{ bottom: insets.bottom + 16 }}
      >
        <Text className="text-white text-sm bg-black/50 px-4 py-2 rounded-full">
          {addFriend.isPending
            ? t("フレンド登録中...")
            : scanned
              ? t("読み取り完了")
              : t("QR コードを枠内に収めてください")}
        </Text>
      </View>
      {exchangeResult ? (
        <ExchangeResultLayer
          key={`${exchangeResult.kind}-${exchangeResult.uid}`}
          result={exchangeResult}
          onDone={closeExchangeResult}
          onShowMyQr={onShowMyQr}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  meishiCard: {
    maxWidth: 440,
  },
  qrCard: {
    boxShadow: "0px 4px 12px rgba(0, 0, 0, 0.08)",
  },
  // 「画像で保存」のキャプチャ対象を画面外へ飛ばす（display: none では
  // view-shot / html-to-image で撮れないため）。
  offscreenCard: {
    position: "absolute",
    top: -10000,
    left: -10000,
  },
  camera: {
    flex: 1,
  },
});
