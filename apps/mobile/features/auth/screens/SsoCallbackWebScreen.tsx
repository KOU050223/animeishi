import { useClerk } from "@clerk/expo";
import { Link, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { useTranslation } from "react-i18next";
import { handleOAuthRedirect } from "@mobile/features/auth/googleAuth";
import { featureFlags } from "@mobile/lib/featureFlags";
import { useThemeColors } from "@mobile/lib/theme";

const INTERNAL_CALLBACK_ROUTES = new Map<string, Href>([
  ["/", "/"],
  ["/passkey-prompt", "/passkey-prompt"],
  ["/onboarding?fresh=1", "/onboarding?fresh=1"],
]);

export function SsoCallbackWebScreen() {
  const clerk = useClerk();
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [failed, setFailed] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const navigate = async (to: string) => {
      // clerk-js はフローで指定した遷移先（絶対/相対 URL 両方あり得る）を渡す。
      // 同一オリジンだけ SPA 遷移し、それ以外や解釈不能な値は
      // ブラウザ遷移に任せる（router.replace は外部 URL を握りつぶすため）。
      try {
        const url = new URL(to, window.location.origin);
        if (url.origin === window.location.origin) {
          const knownRoute = INTERNAL_CALLBACK_ROUTES.get(
            url.pathname + url.search + url.hash,
          );
          if (knownRoute) {
            router.replace(knownRoute);
            return;
          }
        }
      } catch {}
      window.location.href = to;
    };

    handleOAuthRedirect({
      handleRedirectCallback: (params, customNavigate) =>
        clerk.handleRedirectCallback(params, customNavigate),
      navigate,
      signUpForceRedirectUrl: featureFlags.passkey
        ? new URL("/passkey-prompt", window.location.origin).toString()
        : new URL("/onboarding?fresh=1", window.location.origin).toString(),
    }).catch(() => setFailed(true));
  }, [clerk, router]);

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900 items-center justify-center"
      edges={["top", "bottom"]}
    >
      {failed ? (
        <View className="items-center px-8">
          <Text
            className="text-danger text-center mb-4"
            testID="sso-callback-error"
          >
            {t("サインインを完了できませんでした。もう一度お試しください。")}
          </Text>
          <Link href="/sign-in" asChild>
            <TouchableOpacity
              accessibilityRole="link"
              testID="sso-callback-back-to-sign-in"
            >
              <Text className="text-blue-600 dark:text-blue-400">
                {t("サインイン画面に戻る")}
              </Text>
            </TouchableOpacity>
          </Link>
        </View>
      ) : (
        <View className="items-center">
          <ActivityIndicator size="large" color={colors.primaryText} />
          <Text className="mt-4 text-secondary">
            {t("サインインを完了しています…")}
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}
