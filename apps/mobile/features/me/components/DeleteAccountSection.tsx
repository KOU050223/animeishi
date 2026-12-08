import { Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

export function DeleteAccountSection() {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <View className="mt-10 border-t border-slate-200 dark:border-slate-700 px-4 pt-6">
      <TouchableOpacity
        className="items-center rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950 py-3"
        onPress={() => router.push("/delete-account")}
        accessibilityRole="button"
        accessibilityLabel={t("アカウントを削除")}
      >
        <Text className="font-semibold text-danger">
          {t("アカウントを削除")}
        </Text>
      </TouchableOpacity>
      <Text className="mt-2 text-center text-xs text-muted">
        {t("削除するとすべてのデータが失われ、元に戻せません")}
      </Text>
    </View>
  );
}
