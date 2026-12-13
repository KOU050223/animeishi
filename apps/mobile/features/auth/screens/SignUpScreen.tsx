import { useAuth, useClerk, useSignUp } from "@clerk/expo";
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
import { useEffect, useState, type ReactNode } from "react";
import {
  GUEST_CTA_SOURCE_PARAM,
  normalizeGuestCtaSource,
} from "@animeishi/observability";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { useTranslation } from "react-i18next";
import { Input } from "@mobile/components/ui";
import { GoogleAuthButton } from "@mobile/features/auth/components/GoogleAuthButton";
import * as v from "valibot";
import { signUpSchema } from "@mobile/features/auth/validators";
import {
  getClerkErrorCode,
  throwIfAuthError,
  toAuthErrorMessage,
} from "@mobile/features/auth/authErrors";
import { recoverExistingSession } from "@mobile/features/auth/recoverExistingSession";
import { useSignOut } from "@mobile/features/auth/useSignOut";
import { featureFlags } from "@mobile/lib/featureFlags";
import {
  activateSessionWithPostAuthFlow,
  usePostAuthFlowStore,
  type PostAuthStep,
} from "@mobile/features/auth/postAuthFlow";
import { PasskeyRegisterPrompt } from "@mobile/features/auth/components/PasskeyRegisterPrompt";
import { useThemeColors } from "@mobile/lib/theme";
import { trackEvent } from "@mobile/lib/events";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

export type SignUpScreenParams = Record<string, string | undefined>;

export function SignUpScreen({ params }: { params: SignUpScreenParams }) {
  const { t } = useTranslation();
  const { signUp } = useSignUp();
  const { isLoaded } = useAuth();
  const signOut = useSignOut();
  const { client, setActive } = useClerk();
  const router = useRouter();
  useTrackSharePageCtaTap(params);

  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [pendingVerification, setPendingVerification] = useState(false);
  const [pendingPasskeyPrompt, setPendingPasskeyPrompt] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function activateSessionAndContinue(): Promise<unknown> {
    if (!signUp) return null;
    const nextStep: PostAuthStep = featureFlags.passkey
      ? "passkey-prompt"
      : "onboarding";
    const { error: finalizeError } = await activateSessionWithPostAuthFlow(
      nextStep,
      () => signUp.finalize().catch((err: unknown) => ({ error: err })),
      (res) => Boolean(res.error),
    );
    if (finalizeError) {
      return finalizeError;
    }
    if (nextStep === "passkey-prompt") {
      setPendingPasskeyPrompt(true);
      return null;
    }
    router.replace("/onboarding");
    return null;
  }

  function handlePasskeyPromptDone() {
    usePostAuthFlowStore.getState().enter("onboarding");
    router.replace("/onboarding");
  }

  async function handleSignUp() {
    if (!isLoaded || !signUp) return;

    const parsed = v.safeParse(signUpSchema, {
      email,
      password,
      passwordConfirmation,
      username,
    });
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
        const { error: signUpError } = await signUp.password({
          emailAddress: parsed.output.email,
          password: parsed.output.password,
          username: parsed.output.username,
        });
        throwIfAuthError(signUpError);

        if (signUp.status === "complete" && signUp.createdSessionId) {
          throwIfAuthError(await activateSessionAndContinue());
          return;
        }

        // メール認証が求められているときだけ認証コード画面へ進む。
        // 認証不要なインスタンスで無条件に sendEmailCode すると
        // 400 になるため、unverified/missing に email_address があるかで分岐する。
        const emailNeedsVerification =
          signUp.unverifiedFields?.includes("email_address") ||
          signUp.missingFields?.includes("email_address");
        if (emailNeedsVerification) {
          const { error: sendError } =
            await signUp.verifications.sendEmailCode();
          throwIfAuthError(sendError);
          setPendingVerification(true);
          return;
        }

        setError(
          t("サインアップを完了できませんでした。もう一度お試しください。"),
        );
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
        setError(toAuthErrorMessage(err, t, "サインアップに失敗しました"));
      }
    })().finally(() => setLoading(false));
  }

  async function handleVerify() {
    if (!isLoaded || !signUp) return;

    setLoading(true);
    setError(null);

    // React Compiler は try/finally を扱えずコンポーネントの最適化を諦めるため、
    // 後始末は Promise の finally で行う。
    await (async () => {
      try {
        const { error: verifyError } =
          await signUp.verifications.verifyEmailCode({ code });
        throwIfAuthError(verifyError);
        if (signUp.status === "complete" && signUp.createdSessionId) {
          throwIfAuthError(await activateSessionAndContinue());
        }
      } catch (err: unknown) {
        setError(toAuthErrorMessage(err, t, "認証コードの検証に失敗しました"));
      }
    })().finally(() => setLoading(false));
  }

  if (pendingPasskeyPrompt) {
    return (
      <SafeAreaView
        className="flex-1 bg-white dark:bg-slate-900"
        edges={["top", "bottom"]}
      >
        <View className="flex-1 justify-center px-6 py-10">
          <PasskeyRegisterPrompt onDone={handlePasskeyPromptDone} />
        </View>
      </SafeAreaView>
    );
  }

  if (pendingVerification) {
    return (
      <AuthFormShell>
        <VerifyEmailForm
          email={email}
          code={code}
          onChangeCode={setCode}
          error={error}
          loading={loading}
          onSubmit={handleVerify}
        />
      </AuthFormShell>
    );
  }

  return (
    <AuthFormShell>
      <Text className="text-3xl font-bold text-center mb-8 text-foreground">
        {t("アニ名刺")}
      </Text>

      <Text className="text-xl font-semibold mb-6 text-foreground">
        {t("アカウント作成")}
      </Text>

      <Input
        className="border border-slate-300 dark:border-slate-600 rounded-lg px-4 py-3 mb-4 text-base text-foreground"
        placeholder={t("メールアドレス")}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        testID="email-input"
      />

      <Input
        className="border border-slate-300 dark:border-slate-600 rounded-lg px-4 py-3 mb-4 text-base text-foreground"
        placeholder={t("ユーザー名")}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        testID="username-input"
      />

      <Input
        className="border border-slate-300 dark:border-slate-600 rounded-lg px-4 py-3 mb-4 text-base text-foreground"
        placeholder={t("パスワード（英字+数字、8文字以上）")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        testID="password-input"
      />

      <Input
        className="border border-slate-300 dark:border-slate-600 rounded-lg px-4 py-3 mb-4 text-base text-foreground"
        placeholder={t("パスワード（確認）")}
        value={passwordConfirmation}
        onChangeText={setPasswordConfirmation}
        secureTextEntry
        testID="password-confirmation-input"
      />

      <ErrorMessage error={error} />

      {Platform.OS === "web" && (
        <View
          id="clerk-captcha"
          className="mb-4 items-center"
          testID="clerk-captcha"
        />
      )}

      <SubmitButton
        label={t("アカウント作成")}
        loading={loading}
        onPress={handleSignUp}
        className="mb-4"
        testID="sign-up-button"
      />

      {featureFlags.googleSignIn && (
        <>
          <View className="flex-row items-center mb-4">
            <View className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
            <Text className="mx-3 text-sm text-muted">{t("または")}</Text>
            <View className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
          </View>
          <GoogleAuthButton onError={setError} />
        </>
      )}

      <SignUpLegalLinks />
    </AuthFormShell>
  );
}

function AuthFormShell({ children }: { children: ReactNode }) {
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
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Text className="text-danger text-sm mb-4" testID="error-message">
      {error}
    </Text>
  );
}

function SubmitButton({
  label,
  loading,
  onPress,
  className,
  testID,
}: {
  label: string;
  loading: boolean;
  onPress: () => void;
  className?: string;
  testID: string;
}) {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      className={`bg-indigo-600 rounded-lg py-4 items-center ${className ?? ""}`}
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color={colors.onPrimary} />
      ) : (
        <Text className="text-white font-semibold text-base">{label}</Text>
      )}
    </TouchableOpacity>
  );
}

function VerifyEmailForm({
  email,
  code,
  onChangeCode,
  error,
  loading,
  onSubmit,
}: {
  email: string;
  code: string;
  onChangeCode: (next: string) => void;
  error: string | null;
  loading: boolean;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Text className="text-xl font-semibold mb-2 text-foreground">
        {t("メールを確認してください")}
      </Text>
      <Text className="text-muted mb-6">
        {t("{{email}} に送信された認証コードを入力してください", { email })}
      </Text>

      <Input
        className="border border-slate-300 dark:border-slate-600 rounded-lg px-4 py-3 mb-4 text-base tracking-widest text-center text-foreground"
        placeholder={t("認証コード")}
        value={code}
        onChangeText={onChangeCode}
        keyboardType="number-pad"
        testID="verification-code-input"
      />

      <ErrorMessage error={error} />

      <SubmitButton
        label={t("確認")}
        loading={loading}
        onPress={onSubmit}
        testID="verify-button"
      />
    </>
  );
}

function SignUpLegalLinks() {
  const { t } = useTranslation();
  return (
    <>
      <Text className="text-center text-xs text-muted mb-2">
        {t("アカウントを作成することで、以下に同意したものとみなします")}
      </Text>
      <View className="flex-row justify-center gap-4 mb-4">
        <Link href="/terms" testID="terms-link">
          <Text className="text-primary-text font-semibold">
            {t("利用規約")}
          </Text>
        </Link>
        <Link href="/privacy" testID="privacy-link">
          <Text className="text-primary-text font-semibold">
            {t("プライバシーポリシー")}
          </Text>
        </Link>
      </View>

      <View className="flex-row justify-center">
        <Text className="text-secondary">
          {t("すでにアカウントをお持ちの方は ")}
        </Text>
        <Link href="/(auth)/sign-in" testID="sign-in-link">
          <Text className="text-primary-text font-semibold">
            {t("サインイン")}
          </Text>
        </Link>
      </View>
    </>
  );
}

function useTrackSharePageCtaTap(params: SignUpScreenParams) {
  const source = normalizeGuestCtaSource(params[GUEST_CTA_SOURCE_PARAM]);

  useEffect(() => {
    if (!source) return;
    trackEvent("guest_cta_tap", { source }, { screen: "sign-up" });
  }, [source]);
}
