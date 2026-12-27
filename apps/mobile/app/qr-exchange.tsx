import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { BackButton } from "@mobile/components/ui";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { QrSection } from "@mobile/features/friends/components/QrSection";

export default function QrExchangeRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/meishicho");
  };
  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <Stack.Screen
        options={{
          title: t("QR交換"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="qr-exchange-back-button"
            />
          ),
        }}
      />
      <QrSection
        initialMode={
          mode === "scan"
            ? "scan"
            : mode === "generate"
              ? "generate"
              : undefined
        }
      />
    </SafeAreaView>
  );
}
