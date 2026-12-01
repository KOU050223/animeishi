import { useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { Input } from "@/components/ui";
import { alert } from "@/lib/dialog";
import { useThemeColors, type ThemeColors } from "@/lib/theme";
import { resolvePlaceName } from "@/features/exchange-records/exchangePlace";
import type { ExchangeRecordUpdate } from "@/features/exchange-records/useExchangeRecords";

const EXCHANGE_PLACE_MAX_LENGTH = 100;
const EXCHANGE_EVENT_MAX_LENGTH = 100;

// 場所の入力欄 + 「場所を残す」ボタン。位置の解決中はボタンを無効化する。
function PlaceField({
  value,
  resolving,
  colors,
  onChange,
  onResolve,
}: {
  value: string;
  resolving: boolean;
  colors: ThemeColors;
  onChange: (text: string) => void;
  onResolve: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View>
      <Text
        style={{
          fontSize: 13,
          fontWeight: "600",
          color: colors.text,
          marginBottom: 6,
        }}
      >
        {t("場所")}
      </Text>
      <Input
        value={value}
        onChangeText={onChange}
        maxLength={EXCHANGE_PLACE_MAX_LENGTH}
        placeholder={t("例: 東京ビッグサイト、駅前のカフェ")}
        style={{
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 8,
          padding: 12,
          fontSize: 16,
          color: colors.text,
        }}
      />
      <Pressable
        onPress={onResolve}
        disabled={resolving}
        accessibilityRole="button"
        accessibilityLabel={t("現在地から場所を残す")}
        accessibilityState={{ disabled: resolving }}
        style={{
          marginTop: 8,
          paddingVertical: 10,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: "center",
          flexDirection: "row",
          justifyContent: "center",
          gap: 8,
          opacity: resolving ? 0.6 : 1,
        }}
      >
        {resolving ? <ActivityIndicator color={colors.primaryText} /> : null}
        <Text style={{ fontWeight: "600", color: colors.text }}>
          {t("場所を残す")}
        </Text>
      </Pressable>
      <Text style={{ fontSize: 11, marginTop: 4, color: colors.textMuted }}>
        {t("位置情報は地名に変換して端末上で破棄します")}
      </Text>
    </View>
  );
}

// イベント名の自由入力欄。
function EventField({
  eventName,
  colors,
  onChangeName,
}: {
  eventName: string;
  colors: ThemeColors;
  onChangeName: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View>
      <Text
        style={{
          fontSize: 13,
          fontWeight: "600",
          color: colors.text,
          marginTop: 16,
          marginBottom: 6,
        }}
      >
        {t("イベント")}
      </Text>
      <Input
        value={eventName}
        onChangeText={onChangeName}
        maxLength={EXCHANGE_EVENT_MAX_LENGTH}
        placeholder={t("イベント名を入力")}
        style={{
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 8,
          padding: 12,
          fontSize: 16,
          color: colors.text,
        }}
      />
    </View>
  );
}

/**
 * 交換記録の場所・イベント編集シート（issue #661）。
 * 交換直後の任意シートと、名刺帳の相手詳細からの後付け編集の両方で使う。
 *
 * - 「場所を残す」を押したときだけ位置権限を求め、座標は端末上で
 *   地名に変換して破棄する（resolvePlaceName がテキストだけを返す）。
 * - イベントは自由入力で残す。
 * - スキップ（何も残さず閉じる）は常にできる。
 */
export function ExchangeRecordSheet({
  visible,
  initialPlaceName,
  initialEventName,
  saving = false,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  initialPlaceName: string | null;
  initialEventName: string | null;
  saving?: boolean;
  onClose: () => void;
  onSubmit: (update: ExchangeRecordUpdate) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();

  const [placeName, setPlaceName] = useState(initialPlaceName ?? "");
  const [eventName, setEventName] = useState(initialEventName ?? "");
  const [resolvingPlace, setResolvingPlace] = useState(false);
  // 場所解決の待機中に手入力があったことを記録する。完了時に
  // 手入力を上書きしないためのフラグ（state にすると解決完了より
  // 先に再レンダーされるので ref で持つ）。
  const placeEditedWhileResolving = useRef(false);

  // シートが開くたび入力を最新の記録値に戻す（FriendNoteSheet と同じ
  // レンダー中リセットで effect の同期 setState を避ける）。
  const [prevSync, setPrevSync] = useState({
    visible,
    initialPlaceName,
    initialEventName,
  });
  if (
    prevSync.visible !== visible ||
    prevSync.initialPlaceName !== initialPlaceName ||
    prevSync.initialEventName !== initialEventName
  ) {
    setPrevSync({
      visible,
      initialPlaceName,
      initialEventName,
    });
    if (visible) {
      setPlaceName(initialPlaceName ?? "");
      setEventName(initialEventName ?? "");
    }
  }

  async function onPressResolvePlace() {
    setResolvingPlace(true);
    placeEditedWhileResolving.current = false;
    // try/finally は React Compiler が扱えないため、catch の後に
    // 解除を書く構造にしている。
    try {
      const result = await resolvePlaceName();
      // 待機中に場所欄を手入力していたら、その入力を優先して
      // 取得結果は適用しない。
      if (result.kind === "ok" && !placeEditedWhileResolving.current) {
        setPlaceName(result.name);
      } else if (result.kind === "denied") {
        alert(
          t("位置情報が許可されていません"),
          t("場所は手入力でも残せます"),
          {
            okLabel: "OK",
          },
        );
      } else if (result.kind === "unavailable") {
        alert(t("場所を特定できませんでした"), t("場所は手入力でも残せます"), {
          okLabel: "OK",
        });
      }
    } catch {
      alert(t("場所を特定できませんでした"), t("場所は手入力でも残せます"), {
        okLabel: "OK",
      });
    }
    setResolvingPlace(false);
  }

  function onChangePlaceName(text: string) {
    setPlaceName(text);
    if (resolvingPlace) placeEditedWhileResolving.current = true;
  }

  function onSubmitPressed() {
    const trimmedPlace = placeName.trim() || null;
    const trimmedEvent = eventName.trim() || null;
    onSubmit({ placeName: trimmedPlace, eventName: trimmedEvent });
  }

  return (
    <Modal
      transparent
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            alignItems: "center",
          }}
        >
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("出会いの記録をやめる")}
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
          />
          <Pressable
            onPress={() => {}}
            accessibilityRole="none"
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              padding: 16,
              // Modal は全画面を覆うため下端はホームインジケータまで届く
              // （issue #462）。
              paddingBottom: 32 + (initialWindowMetrics?.insets.bottom ?? 0),
              width: "100%",
              maxWidth: 560,
            }}
          >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "bold",
                  marginBottom: 4,
                  color: colors.text,
                }}
              >
                {t("出会いを記録する")}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  marginBottom: 12,
                  color: colors.textMuted,
                }}
              >
                {t("自分の名刺帳にだけ残る記録です")}
              </Text>

              <PlaceField
                value={placeName}
                resolving={resolvingPlace}
                colors={colors}
                onChange={onChangePlaceName}
                onResolve={onPressResolvePlace}
              />
              <EventField
                eventName={eventName}
                colors={colors}
                onChangeName={setEventName}
              />

              <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel={t("スキップ")}
                  style={{
                    flex: 1,
                    paddingVertical: 12,
                    borderRadius: 8,
                    backgroundColor: colors.surfaceMuted,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ fontWeight: "600", color: colors.text }}>
                    {t("スキップ")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={onSubmitPressed}
                  disabled={saving}
                  accessibilityRole="button"
                  accessibilityLabel={t("保存")}
                  accessibilityState={{ disabled: saving }}
                  style={{
                    flex: 1,
                    paddingVertical: 12,
                    borderRadius: 8,
                    backgroundColor: colors.primary,
                    alignItems: "center",
                    opacity: saving ? 0.6 : 1,
                  }}
                >
                  <Text style={{ fontWeight: "600", color: colors.onPrimary }}>
                    {saving ? t("保存中…") : t("保存")}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
