import { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useAuth, useClerk } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { useGoogleAuth } from "@/features/auth/googleAuth";
import {
  getClerkErrorCode,
  toAuthErrorMessage,
} from "@/features/auth/authErrors";
import { recoverExistingSession } from "@/features/auth/recoverExistingSession";
import { useSignOut } from "@/features/auth/useSignOut";
import { onboardingPending } from "@/features/onboarding";
import { useThemeColors } from "@/lib/theme";

type Props = {
  onError: (message: string | null) => void;
};

export function GoogleAuthButton({ onError }: Props) {
  const { t } = useTranslation();
  const { startGoogleAuth } = useGoogleAuth();
  const { isLoaded, isSignedIn } = useAuth();
  const signOut = useSignOut();
  const { client, setActive } = useClerk();
  const router = useRouter();
  const colors = useThemeColors();

  const [loading, setLoading] = useState(false);

  async function handlePress() {
    if (!isLoaded || !setActive) return;
    setLoading(true);
    onError(null);

    const reportFailure = async (err: unknown) => {
      if (getClerkErrorCode(err) === "session_exists") {
        const recovered = await recoverExistingSession({
          client,
          setActive,
          signOut,
        });
        if (recovered === "activated") {
          router.replace("/");
        } else {
          onError(
            t(
              "既存のセッションを復元できませんでした。もう一度お試しください。",
            ),
          );
        }
        return;
      }
      onError(
        toAuthErrorMessage(err, t, "Google でのサインインに失敗しました"),
      );
    };

    // React Compiler は try/finally を扱えずコンポーネントの最適化を諦めるため、
    // 後始末は Promise の finally で行う。
    await (async () => {
      try {
        if (isSignedIn) {
          await signOut();
        }

        const result = await startGoogleAuth();

        if (result.status === "session-created") {
          if (result.isNewUser) onboardingPending.current = true;
          let activationError: unknown;
          let activationFailed = false;
          try {
            await setActive({ session: result.sessionId });
          } catch (err) {
            activationFailed = true;
            activationError = err;
          }
          if (activationFailed) {
            onboardingPending.current = false;
            await reportFailure(activationError);
            return;
          }
          router.replace(result.isNewUser ? "/onboarding" : "/");
        } else if (result.status === "incomplete") {
          onError(
            t(
              "Google でのサインインを完了できませんでした。もう一度お試しください。",
            ),
          );
        }
      } catch (err: unknown) {
        await reportFailure(err);
      }
    })().finally(() => setLoading(false));
  }

  return (
    <TouchableOpacity
      className="border border-slate-300 dark:border-slate-600 rounded-lg py-4 items-center mb-4 flex-row justify-center"
      onPress={handlePress}
      disabled={loading}
      accessibilityRole="button"
      testID="google-sign-in-button"
    >
      {loading ? (
        <ActivityIndicator color={colors.primaryText} />
      ) : (
        <>
          <Ionicons name="logo-google" size={18} color={colors.primaryText} />
          <Text className="text-foreground font-semibold text-base ml-2">
            {t("Google で続ける")}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}
