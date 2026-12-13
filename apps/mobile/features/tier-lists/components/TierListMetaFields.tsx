import { Switch, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Input } from "@mobile/components/ui";
import { useThemeColors } from "@mobile/lib/theme";

const DESCRIPTION_MAX_LENGTH = 500;

export function TierListMetaFields({
  description,
  onChangeDescription,
  isPublic,
  shareToken,
  onChangeIsPublic,
  disabled,
  testIDPrefix,
}: {
  description: string;
  onChangeDescription: (next: string) => void;
  isPublic: boolean;
  shareToken: string | null;
  onChangeIsPublic: (next: boolean) => void;
  disabled: boolean;
  testIDPrefix: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();

  return (
    <>
      <Input
        value={description}
        onChangeText={onChangeDescription}
        placeholder={t("説明（任意）")}
        maxLength={DESCRIPTION_MAX_LENGTH}
        multiline
        numberOfLines={2}
        testID={`${testIDPrefix}-description`}
        className="rounded-lg border border-slate-300 p-3 text-base text-foreground dark:border-slate-600"
      />
      <View className="flex-row items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
        <View className="mr-3 flex-1">
          <Text className="text-sm font-medium text-foreground">
            {t("ひろばに公開する")}
          </Text>
          <Text className="mt-0.5 text-xs text-muted">
            {isPublic
              ? t("公開中。ひろばの一覧に表示されます")
              : t("ひろばには表示されません")}
          </Text>
        </View>
        <Switch
          value={isPublic}
          onValueChange={onChangeIsPublic}
          disabled={disabled}
          trackColor={{ false: colors.surfaceMuted, true: colors.primaryText }}
          accessibilityLabel={t("ひろばに公開する")}
          testID={`${testIDPrefix}-public-toggle`}
        />
      </View>
      {shareToken ? (
        <Text className="text-xs text-muted">
          {isPublic
            ? t(
                "リンク共有中です。ひろばへの掲載とは別に、URL を知っている人も見られます",
              )
            : t(
                "リンク共有中です。ひろばには載らず、URL を知っている人だけが見られます",
              )}
        </Text>
      ) : null}
    </>
  );
}
