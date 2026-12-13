import { Link } from "expo-router";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { useThemeColors } from "@mobile/lib/theme";

export function SsoCallbackNativeScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900 items-center justify-center"
      edges={["top", "bottom"]}
    >
      <View className="items-center">
        <ActivityIndicator size="large" color={colors.primaryText} />
        <Text className="mt-4 text-secondary">
          {t("サインインを完了しています…")}
        </Text>
        <Link href="/sign-in" asChild>
          <TouchableOpacity
            className="mt-6"
            accessibilityRole="link"
            testID="sso-callback-back-to-sign-in"
          >
            <Text className="text-blue-600 dark:text-blue-400">
              {t("サインイン画面に戻る")}
            </Text>
          </TouchableOpacity>
        </Link>
      </View>
    </SafeAreaView>
  );
}
