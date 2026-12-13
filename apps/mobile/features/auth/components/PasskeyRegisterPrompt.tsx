import { useEffect, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useUser } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { toAuthErrorMessage } from "@mobile/features/auth/authErrors";
import { usePostAuthFlowStore } from "@mobile/features/auth/postAuthFlow";
import { useThemeColors } from "@mobile/lib/theme";

type Props = {
  onDone: () => void;
};

export function PasskeyRegisterPrompt({ onDone }: Props) {
  const { t } = useTranslation();
  const { user, isLoaded } = useUser();
  const colors = useThemeColors();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasPasskeys = (user?.passkeys?.length ?? 0) > 0;

  useEffect(
    () => () => {
      usePostAuthFlowStore.getState().leave("passkey-prompt");
    },
    [],
  );

  useEffect(() => {
    if (isLoaded && user && hasPasskeys) onDone();
  }, [isLoaded, user, hasPasskeys, onDone]);

  async function handleRegister() {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      await user.createPasskey();
    } catch (err: unknown) {
      setLoading(false);
      // NotAllowedError はダイアログのキャンセル等を含むため静かに画面に留まる。
      if (err instanceof Error && err.name === "NotAllowedError") {
        return;
      }
      setError(toAuthErrorMessage(err, t, "パスキーの登録に失敗しました"));
      return;
    }
    onDone();
  }

  if (!isLoaded || !user || hasPasskeys) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color={colors.primaryText} />
      </View>
    );
  }

  return (
    <View className="w-full max-w-[420px] self-center md:rounded-2xl md:border md:border-slate-200 md:dark:border-slate-700 md:p-8">
      <Text className="text-xl font-semibold mb-2 text-foreground">
        {t("パスキーを登録しますか？")}
      </Text>
      <Text className="text-muted mb-2">
        {t(
          "パスキーを登録すると、次回から Touch ID などで簡単にサインインできます",
        )}
      </Text>
      <Text className="text-sm text-muted mb-6">
        {t("あとからプロフィール画面でも登録できます")}
      </Text>

      {error && (
        <Text className="text-danger text-sm mb-4" testID="error-message">
          {error}
        </Text>
      )}

      <TouchableOpacity
        className="bg-indigo-600 rounded-lg py-4 items-center mb-4"
        onPress={handleRegister}
        disabled={loading}
        testID="register-passkey-button"
        accessibilityRole="button"
        accessibilityLabel={t("パスキーを登録")}
      >
        {loading ? (
          <ActivityIndicator color={colors.onPrimary} />
        ) : (
          <Text className="text-white font-semibold text-base">
            {t("パスキーを登録")}
          </Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        className="py-2 items-center"
        onPress={onDone}
        disabled={loading}
        testID="skip-passkey-button"
        accessibilityRole="button"
        accessibilityLabel={t("あとで")}
      >
        <Text className="text-muted font-semibold">{t("あとで")}</Text>
      </TouchableOpacity>
    </View>
  );
}
