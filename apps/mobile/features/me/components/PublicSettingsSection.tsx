import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { SegmentedControl } from "@mobile/components/ui/SegmentedControl";
import type { SectionVisibility } from "@mobile/features/mypage/visibility";

/** 公開範囲を選ぶ行（セクションごと）か、別画面へ進む行（SNS リンクのように項目ごとに決めるもの） */
export type PublicSettingItem =
  | {
      key: string;
      label: string;
      description: string;
      choices: readonly SectionVisibility[];
      value: SectionVisibility;
    }
  | {
      key: string;
      label: string;
      description: string;
      onPress: () => void;
    };

export function PublicSettingsSection({
  items,
  disabled,
  onChange,
}: {
  items: PublicSettingItem[];
  disabled: boolean;
  onChange: (key: string, visibility: SectionVisibility) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="mt-8 px-4" testID="public-settings">
      <Text className="mb-3 text-base font-semibold text-foreground">
        {t("公開設定")}
      </Text>
      {items.map((item) => (
        <VisibilityRow
          key={item.key}
          item={item}
          disabled={disabled}
          onChange={onChange}
        />
      ))}
    </View>
  );
}

function choiceLabel(t: TFunction, visibility: SectionVisibility): string {
  switch (visibility) {
    case "public":
      return t("全体公開");
    case "friends":
      return t("交換相手だけ");
    case "private":
      return t("非公開");
  }
}

function VisibilityRow({
  item,
  disabled,
  onChange,
}: {
  item: PublicSettingItem;
  disabled: boolean;
  onChange: (key: string, visibility: SectionVisibility) => void;
}) {
  const { t } = useTranslation();
  if ("onPress" in item) {
    return (
      <Pressable
        className="mb-2 flex-row items-center rounded-xl bg-background px-4 py-3"
        onPress={item.onPress}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        testID={`visibility-${item.key}`}
      >
        <View className="mr-3 flex-1">
          <Text className="font-medium text-foreground">{item.label}</Text>
          <Text className="mt-1 text-xs text-muted">{item.description}</Text>
        </View>
        <Text className="text-primary-text">›</Text>
      </Pressable>
    );
  }
  return (
    <View
      className="mb-2 rounded-xl bg-background px-4 py-3"
      testID={`visibility-${item.key}`}
    >
      <Text className="font-medium text-foreground">{item.label}</Text>
      <Text className="mt-1 text-xs text-muted">{item.description}</Text>
      <SegmentedControl
        className="mt-3 flex-row rounded-xl bg-surface-strong p-0.5"
        items={item.choices.map((choice) => ({
          label: choiceLabel(t, choice),
          active: item.value === choice,
          onPress: () => {
            if (!disabled && item.value !== choice) onChange(item.key, choice);
          },
          accessibilityLabel: t("{{section}}を{{visibility}}にする", {
            section: item.label,
            visibility: choiceLabel(t, choice),
          }),
          testID: `visibility-${item.key}-${choice}`,
        }))}
      />
    </View>
  );
}
