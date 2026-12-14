import { Linking, Modal, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useForceUpdateCheck } from "./useForceUpdateCheck";
import { useForceUpdateStore } from "./store";

export const APP_STORE_URL = "https://apps.apple.com/app/id6841388254";

export function ForceUpdateGate() {
  useForceUpdateCheck();
  const required = useForceUpdateStore((s) => s.required);
  const { t } = useTranslation();

  return (
    <Modal
      visible={required}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={() => {}}
    >
      <View
        className="flex-1 items-center justify-center gap-4 bg-white px-8 dark:bg-slate-900"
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
    </Modal>
  );
}
