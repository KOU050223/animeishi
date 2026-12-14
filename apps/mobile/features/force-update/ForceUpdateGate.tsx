import {
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useForceUpdateCheck } from "./useForceUpdateCheck";
import { useForceUpdateStore } from "./store";

export const APP_STORE_URL = "https://apps.apple.com/app/id6841388254";

export function ForceUpdateGate() {
  useForceUpdateCheck();
  const required = useForceUpdateStore((s) => s.required);
  const { t } = useTranslation();

  if (!required) return null;
  // Modal にしないのは、実績のお祝い等の別の Modal が出ているあいだ iOS が
  // 新しい Modal を出さず、閉じたあとも更新画面が出ないままになるため。
  // ルートの最前面に重ね、他の Modal が閉じれば必ず見えるようにする。
  return (
    <View
      style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}
      className="items-center justify-center gap-4 bg-white px-8 dark:bg-slate-900"
      accessibilityViewIsModal
      testID="force-update-screen"
    >
      <Text className="text-center text-xl font-bold text-foreground">
        {t("アップデートが必要です")}
      </Text>
      <Text className="text-center text-sm text-secondary">
        {t(
          "お使いのバージョンは利用できなくなりました。App Store から最新版に更新してください。",
        )}
      </Text>
      <TouchableOpacity
        className="mt-2 w-full max-w-[320px] items-center rounded-lg bg-indigo-600 py-3"
        onPress={() => void Linking.openURL(APP_STORE_URL)}
        accessibilityRole="link"
        accessibilityLabel={t("App Store で更新する")}
        testID="force-update-open-store"
      >
        <Text className="text-base font-semibold text-white">
          {t("App Store で更新する")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}
