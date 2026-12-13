import { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useUser } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { toAuthErrorMessage } from "@mobile/features/auth/authErrors";
import { useThemeColors } from "@mobile/lib/theme";

type Props = {
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
};

export function PasskeySection({ onSuccess, onError }: Props) {
  const { t } = useTranslation();
  const { user } = useUser();
  const colors = useThemeColors();
  const [loading, setLoading] = useState(false);

  const registeredCount = user?.passkeys?.length ?? 0;

  async function handleRegister() {
    if (!user) return;
    setLoading(true);
    // React Compiler は try/finally を扱えずコンポーネントの最適化を諦めるため、
    // 後始末は Promise の finally で行う。
    await (async () => {
      try {
        await user.createPasskey();
        onSuccess(t("パスキーを登録しました"));
      } catch (err: unknown) {
        // NotAllowedError はダイアログのキャンセル等を含むため静かに握りつぶす。
        if (err instanceof Error && err.name === "NotAllowedError") {
          return;
        }
        onError(toAuthErrorMessage(err, t, "パスキーの登録に失敗しました"));
      }
    })().finally(() => setLoading(false));
  }

  return (
    <View className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3">
      <TouchableOpacity
        className="py-2"
        onPress={handleRegister}
        disabled={loading}
        testID="register-passkey-button"
        accessibilityRole="button"
        accessibilityLabel={t("パスキーを登録")}
      >
        {loading ? (
          <ActivityIndicator color={colors.primaryText} />
        ) : (
          <Text className="font-semibold text-primary-text">
            {t("パスキーを登録")}
          </Text>
        )}
      </TouchableOpacity>
      {registeredCount > 0 && (
        <Text
          className="text-xs text-muted pb-1"
          testID="passkey-registered-count"
        >
          {t("登録済みのパスキー: {{count}}件", { count: registeredCount })}
        </Text>
      )}
    </View>
  );
}
