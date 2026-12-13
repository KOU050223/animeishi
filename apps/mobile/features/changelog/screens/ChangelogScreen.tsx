import { useTranslation } from "react-i18next";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { BackButton } from "@mobile/components/ui";
import {
  FEATURES,
  PLANNED_FEATURES,
  UPDATES,
  type PlannedFeature,
} from "@mobile/features/changelog/changelog";

const ISSUES_URL = "https://github.com/KOU050223/animeishi/issues";

const updateDateFormatters = new Map<string, Intl.DateTimeFormat>();

function formatLatestUpdateDate(language: string): string {
  const latest = UPDATES[0];
  if (!latest) return "";
  const match = latest.date.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
  if (!match || language.startsWith("ja")) return latest.date;
  let formatter = updateDateFormatters.get(language);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    updateDateFormatters.set(language, formatter);
  }
  return formatter.format(
    new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
}

export function ChangelogScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const lastUpdated = formatLatestUpdateDate(i18n.language);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/");
  };

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["bottom"]}
    >
      <Stack.Screen
        options={{
          title: t("機能一覧・更新情報"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="changelog-back-button"
            />
          ),
        }}
      />
      <ScrollView className="flex-1">
        <View className="w-full max-w-2xl self-center px-6 pb-16 pt-4">
          <Text className="mt-2 text-xs text-muted">
            {t("最終更新:")} {lastUpdated}
          </Text>

          <Text className="mt-8 text-base font-semibold text-foreground">
            {t("このアプリでできること")}
          </Text>
          <View className="mt-3 gap-4">
            {FEATURES.map((feature) => (
              <View key={feature.title}>
                <Text className="text-sm font-medium text-foreground">
                  {feature.title}
                </Text>
                <Text className="mt-1 text-sm leading-6 text-secondary">
                  {feature.description}
                </Text>
              </View>
            ))}
          </View>

          <Text className="mt-10 text-base font-semibold text-foreground">
            {t("更新情報")}
          </Text>
          <View className="mt-3 gap-5">
            {UPDATES.map((entry) => (
              <View key={`${entry.date}-${entry.title}`}>
                <Text className="text-xs text-muted">{entry.date}</Text>
                <Text className="mt-1 text-sm font-medium text-foreground">
                  {entry.title}
                </Text>
                {entry.description ? (
                  <Text className="mt-1 text-sm leading-6 text-secondary">
                    {entry.description}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>

          <Text className="mt-10 text-base font-semibold text-foreground">
            {t("今後追加したい機能")}
          </Text>
          <Text className="mt-1 text-xs text-muted">
            {t("タップすると対応する GitHub issue を開きます。")}
          </Text>
          <View className="mt-3 flex-row flex-wrap gap-2">
            {PLANNED_FEATURES.map((item) => (
              <PlannedFeatureChip key={item.title} item={item} />
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function PlannedFeatureChip({ item }: { item: PlannedFeature }) {
  const { t } = useTranslation();
  const label = (
    <>
      <Text className="text-sm text-indigo-700 dark:text-indigo-300">
        {item.title}
      </Text>
      {item.issue ? (
        <Text className="text-xs text-primary-text"> #{item.issue}</Text>
      ) : null}
    </>
  );

  if (!item.issue) {
    return (
      <View className="flex-row items-center rounded-full bg-indigo-50 dark:bg-indigo-950 px-3 py-1.5">
        {label}
      </View>
    );
  }

  return (
    <Pressable
      className="flex-row items-center rounded-full bg-indigo-50 dark:bg-indigo-950 px-3 py-1.5"
      onPress={() => void Linking.openURL(`${ISSUES_URL}/${item.issue}`)}
      accessibilityRole="link"
      accessibilityLabel={t("{{title}}（GitHub issue を開く）", {
        title: item.title,
      })}
      testID={`planned-feature-${item.issue}`}
    >
      {label}
    </Pressable>
  );
}
