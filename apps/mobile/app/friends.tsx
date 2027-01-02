import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { BackButton } from "@mobile/components/ui";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { FriendsSection } from "@mobile/features/friends/components/FriendsSection";

export default function FriendsRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/meishicho");
  };
  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <Stack.Screen
        options={{
          title: t("フレンド"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="friends-back-button"
            />
          ),
        }}
      />
      <FriendsSection />
    </SafeAreaView>
  );
}
