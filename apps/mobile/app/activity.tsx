import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { BackButton } from "@mobile/components/ui";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { ActivityFeedSection } from "@mobile/features/feed/components/ActivityFeedSection";

export default function ActivityRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <Stack.Screen
        options={{
          title: t("フレンドの動き"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="activity-back-button"
            />
          ),
        }}
      />
      <ActivityFeedSection />
    </SafeAreaView>
  );
}
