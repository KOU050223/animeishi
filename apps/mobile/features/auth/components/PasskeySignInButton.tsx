import { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useAuth, useClerk, useSignIn } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import {
  getClerkErrorCode,
  throwIfAuthError,
  toAuthErrorMessage,
} from "@mobile/features/auth/authErrors";
import { recoverExistingSession } from "@mobile/features/auth/recoverExistingSession";
import { useSignOut } from "@mobile/features/auth/useSignOut";
import { useThemeColors } from "@mobile/lib/theme";

type Props = {
  onError: (message: string | null) => void;
};

export function PasskeySignInButton({ onError }: Props) {
  const { t } = useTranslation();
  const { signIn } = useSignIn();
  const { isLoaded, isSignedIn } = useAuth();
  const signOut = useSignOut();
  const { client, setActive } = useClerk();
  const router = useRouter();
  const colors = useThemeColors();

  const [loading, setLoading] = useState(false);

  async function handlePress() {
    if (!isLoaded || !signIn || !setActive) return;
    setLoading(true);
    onError(null);

    // React Compiler は try/finally を扱えずコンポーネントの最適化を諦めるため、
    // 後始末は Promise の finally で行う。
    await (async () => {
      try {
        if (isSignedIn) {
          await signOut();
        }

        const { error } = await signIn.passkey({ flow: "discoverable" });
        throwIfAuthError(error);

        if (signIn.status === "complete" && signIn.createdSessionId) {
          // finalize() は作成済みセッションの setActive を内部で行う。
          const { error: finalizeError } = await signIn.finalize();
          throwIfAuthError(finalizeError);
          router.replace("/");
        } else {
          onError(t("パスキーでのサインインを完了できませんでした"));
        }
      } catch (err: unknown) {
        // WebAuthn の NotAllowedError は「キャンセル / タイムアウト / 未登録」を
        // まとめて含むため、ユーザー操作のキャンセルとして静かに握りつぶす。
        if (err instanceof Error && err.name === "NotAllowedError") {
          return;
        }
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
          toAuthErrorMessage(err, t, "パスキーでのサインインに失敗しました"),
        );
      }
    })().finally(() => setLoading(false));
  }

  return (
    <TouchableOpacity
      className="border border-slate-300 dark:border-slate-600 rounded-lg py-4 items-center mb-4 flex-row justify-center"
      onPress={handlePress}
      disabled={loading}
      accessibilityRole="button"
      testID="passkey-sign-in-button"
    >
      {loading ? (
        <ActivityIndicator color={colors.primaryText} />
      ) : (
        <>
          <Ionicons name="key-outline" size={18} color={colors.primaryText} />
          <Text className="text-foreground font-semibold text-base ml-2">
            {t("パスキーでサインイン")}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}
