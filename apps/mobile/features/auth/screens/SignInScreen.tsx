import { useAuth, useClerk, useSignIn } from "@clerk/expo";
import { Link, useRouter } from "expo-router";
import {
  View,
  Text,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { useState } from "react";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { useTranslation } from "react-i18next";
import { Input } from "@mobile/components/ui";
import { DeviceTrustCodeForm } from "@mobile/features/auth/components/DeviceTrustCodeForm";
import { GoogleAuthButton } from "@mobile/features/auth/components/GoogleAuthButton";
import { PasskeySignInButton } from "@mobile/features/auth/components/PasskeySignInButton";
import * as v from "valibot";
import { signInSchema } from "@mobile/features/auth/validators";
import {
  getClerkErrorCode,
  throwIfAuthError,
  toAuthErrorMessage,
} from "@mobile/features/auth/authErrors";
import { recoverExistingSession } from "@mobile/features/auth/recoverExistingSession";
import { useSignOut } from "@mobile/features/auth/useSignOut";
import { featureFlags } from "@mobile/lib/featureFlags";
import {
  isReviewAccountEmail,
  requestDemoSignInTicket,
} from "@mobile/features/auth/reviewAccount";
import { getIncompleteSignInMessage } from "@mobile/features/auth/signInStatus";
import { useThemeColors } from "@mobile/lib/theme";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

const INPUT_CLASS =
  "border border-slate-300 dark:border-slate-600 rounded-lg px-4 py-3 mb-4 text-base text-foreground";

type Step = "credentials" | "device-code";

export function SignInScreen() {
  const { t } = useTranslation();
  const { signIn } = useSignIn();
  const { isLoaded, isSignedIn } = useAuth();
  const signOut = useSignOut();
  const { client, setActive } = useClerk();
  const router = useRouter();
  const colors = useThemeColors();

  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState("");
  const [codeSentTo, setCodeSentTo] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSignIn() {
    if (!isLoaded || !signIn) return;

    const parsed = v.safeParse(signInSchema, { email, password });
    if (!parsed.success) {
      setError(
        parsed.issues[0]?.message
          ? t(parsed.issues[0].message as TranslationKey)
          : t("入力内容を確認してください"),
      );
      return;
    }

    setLoading(true);
    setError(null);

    // React Compiler は try/finally を扱えずコンポーネントの最適化を諦めるため、
    // 後始末は Promise の finally で行う。
    await (async () => {
      try {
        // 別アカウントへログインし直す場合、既存セッションが残っていると
        // Clerk が "You're already signed in." を返すため、先にサインアウトする
        if (isSignedIn) {
          await signOut();
        }

        const { error: signInError } = await signIn.password({
          identifier: parsed.output.email,
          password: parsed.output.password,
        });
        throwIfAuthError(signInError);

        if (signIn.status === "complete") {
          await finishSignIn();
        } else if (signIn.status === "needs_client_trust") {
          await handleNewDevice(parsed.output.email, parsed.output.password);
        } else {
          setError(getIncompleteSignInMessage(signIn.status, t));
        }
      } catch (err: unknown) {
        if (getClerkErrorCode(err) === "session_exists") {
          const recovered = await recoverExistingSession({
            client,
            setActive,
            signOut,
          });
          if (recovered === "activated") {
            router.replace("/");
          } else {
            setError(
              t(
                "既存のセッションを復元できませんでした。もう一度お試しください。",
              ),
            );
          }
          return;
        }
        setError(toAuthErrorMessage(err, t, "サインインに失敗しました"));
      }
    })().finally(() => setLoading(false));
  }

  async function finishSignIn() {
    if (!signIn) return;
    // finalize() は作成済みセッションの setActive を内部で行う。
    const { error: finalizeError } = await signIn.finalize();
    throwIfAuthError(finalizeError);
    router.replace("/");
  }

  async function handleNewDevice(identifier: string, secret: string) {
    if (!signIn) return;
    if (isReviewAccountEmail(identifier)) {
      const ticket = await requestDemoSignInTicket(identifier, secret);
      throwIfAuthError((await signIn.ticket({ ticket })).error);
      if (signIn.status === "complete") {
        await finishSignIn();
      } else {
        setError(getIncompleteSignInMessage(signIn.status, t));
      }
      return;
    }
    throwIfAuthError((await signIn.mfa.sendEmailCode()).error);
    setCodeSentTo(identifier);
    setStep("device-code");
  }

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["top", "bottom"]}
    >
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerClassName="flex-grow justify-center px-6 py-10"
          keyboardShouldPersistTaps="handled"
        >
          <View className="w-full max-w-[420px] self-center md:rounded-2xl md:border md:border-slate-200 md:dark:border-slate-700 md:p-8">
            <Text className="text-3xl font-bold text-center mb-8 text-foreground">
              {t("アニ名刺")}
            </Text>

            <Text className="text-xl font-semibold mb-6 text-foreground">
              {t("サインイン")}
            </Text>

            {step === "device-code" ? (
              <DeviceTrustCodeForm
                email={codeSentTo}
                onSignedIn={() => router.replace("/")}
                onBack={() => {
                  setStep("credentials");
                  setError(null);
                }}
              />
            ) : (
              <>
                <Input
                  className={INPUT_CLASS}
                  placeholder={t("メールアドレス")}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  testID="email-input"
                />

                <Input
                  className={INPUT_CLASS}
                  placeholder={t("パスワード")}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="password"
                  testID="password-input"
                />

                <Link
                  href={{
                    pathname: "/(auth)/forgot-password",
                    params: email ? { email } : {},
                  }}
                  className="self-end mb-4"
                  testID="forgot-password-link"
                >
                  <Text className="text-sm text-primary-text">
                    {t("パスワードを忘れた場合")}
                  </Text>
                </Link>

                {error && (
                  <Text
                    className="text-danger text-sm mb-4"
                    testID="error-message"
                  >
                    {error}
                  </Text>
                )}

                <TouchableOpacity
                  className="bg-indigo-600 rounded-lg py-4 items-center mb-4"
                  onPress={handleSignIn}
                  disabled={loading}
                  accessibilityRole="button"
                  testID="sign-in-button"
                >
                  {loading ? (
                    <ActivityIndicator color={colors.onPrimary} />
                  ) : (
                    <Text className="text-white font-semibold text-base">
                      {t("サインイン")}
                    </Text>
                  )}
                </TouchableOpacity>

                {(featureFlags.googleSignIn || featureFlags.passkey) && (
                  <View className="flex-row items-center mb-4">
                    <View className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
                    <Text className="mx-3 text-sm text-muted">
                      {t("または")}
                    </Text>
                    <View className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
                  </View>
                )}
                {featureFlags.googleSignIn && (
                  <GoogleAuthButton onError={setError} />
                )}
                {featureFlags.passkey && (
                  <PasskeySignInButton onError={setError} />
                )}

                <View className="flex-row justify-center">
                  <Text className="text-secondary">
                    {t("アカウントをお持ちでない方は ")}
                  </Text>
                  <Link href="/(auth)/sign-up" testID="sign-up-link">
                    <Text className="text-primary-text font-semibold">
                      {t("サインアップ")}
                    </Text>
                  </Link>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
