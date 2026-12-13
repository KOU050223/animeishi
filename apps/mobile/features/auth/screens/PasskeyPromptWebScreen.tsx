import { Redirect, useRouter } from "expo-router";
import { View } from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { PasskeyRegisterPrompt } from "@mobile/features/auth/components/PasskeyRegisterPrompt";
import { featureFlags } from "@mobile/lib/featureFlags";

export function PasskeyPromptWebScreen() {
  const router = useRouter();

  if (!featureFlags.passkey) {
    return <Redirect href="/" />;
  }

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["top", "bottom"]}
    >
      <View className="flex-1 justify-center px-6 py-10">
        <PasskeyRegisterPrompt
          onDone={() => router.replace("/onboarding?fresh=1")}
        />
      </View>
    </SafeAreaView>
  );
}
