import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { SharedWatchHistoryJson } from "@animeishi/shared";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { BackButton } from "@mobile/components/ui";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import { formatYearSeason } from "@mobile/components/anime-list/animeListUtils";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { sharedWatchHistoryQueries } from "@mobile/lib/queries/watchHistories";
import { useThemeColors } from "@mobile/lib/theme";
import {
  WATCH_STATUS_LABELS,
  type WatchState,
} from "@mobile/features/watch-history/watchStatusLabels";

type SharedItem = SharedWatchHistoryJson["items"][number];

const STATE_ORDER: readonly WatchState[] = [
  "WATCHING",
  "WATCHED",
  "WANNA_WATCH",
  "ON_HOLD",
  "STOP_WATCHING",
];

function seasonOnly(seasonName: string | null): string | null {
  return seasonName?.includes("-")
    ? (seasonName.split("-")[1] ?? null)
    : seasonName;
}

function StateChip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 999,
        backgroundColor: selected ? colors.primary : colors.surfaceMuted,
      }}
      accessibilityRole="button"
      {...selectionAccessibilityProps(selected)}
      accessibilityLabel={label}
      testID={testID}
    >
      <Text
        style={{
          fontSize: 12,
          color: selected ? colors.onPrimary : colors.text,
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function ItemRow({ item }: { item: SharedItem }) {
  const { t } = useTranslation();
  const season = formatYearSeason(
    item.seasonYear,
    seasonOnly(item.seasonName),
    t,
  );
  return (
    <WorkDetailPressable
      work={item}
      className="mb-2 flex-row items-center gap-3 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700"
      testID={`shared-watch-history-item-${item.annictWorkId}`}
    >
      <WorkThumbnail
        uri={item.hostedImageUrl}
        title={item.title}
        width={40}
        height={56}
      />
      <View className="flex-1">
        <Text className="text-sm font-medium text-foreground" numberOfLines={2}>
          {item.title}
        </Text>
        <Text className="mt-0.5 text-xs text-muted">
          {[season, t(WATCH_STATUS_LABELS[item.state])]
            .filter(Boolean)
            .join(" ・ ")}
        </Text>
      </View>
    </WorkDetailPressable>
  );
}

export function SharedWatchHistoryScreen({ token }: { token: string | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const [state, setState] = useState<WatchState | null>(null);
  const query = useQuery({
    ...sharedWatchHistoryQueries.query({ token: token ?? "" }),
    enabled: token !== null,
  });
  const data = query.data;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/");
  };

  const states = STATE_ORDER.filter((s) =>
    data?.items.some((item) => item.state === s),
  );
  const items =
    data?.items.filter((item) => state === null || item.state === state) ?? [];

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["bottom"]}
    >
      <Stack.Screen
        options={{
          title: data
            ? t("{{username}}の視聴履歴", { username: data.owner.username })
            : t("視聴履歴"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="shared-watch-history-back"
            />
          ),
        }}
      />
      {token === null || query.isError ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text
            className="text-center text-muted"
            testID="shared-watch-history-not-found"
          >
            {t("この視聴履歴は表示できません")}
          </Text>
        </View>
      ) : query.isLoading || !data ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : (
        <FlatList
          className="w-full max-w-2xl self-center px-6"
          data={items}
          keyExtractor={(item) => String(item.annictWorkId)}
          testID="shared-watch-history-items"
          ListHeaderComponent={
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="py-3"
              contentContainerStyle={{ gap: 6 }}
            >
              <StateChip
                label={t("すべて")}
                selected={state === null}
                onPress={() => setState(null)}
                testID="shared-watch-history-state-all"
              />
              {states.map((s) => (
                <StateChip
                  key={s}
                  label={t(WATCH_STATUS_LABELS[s])}
                  selected={state === s}
                  onPress={() => setState(s)}
                  testID={`shared-watch-history-state-${s}`}
                />
              ))}
            </ScrollView>
          }
          renderItem={({ item }) => <ItemRow item={item} />}
          ListEmptyComponent={
            <Text className="py-8 text-center text-sm text-muted">
              {t("該当する作品がありません")}
            </Text>
          }
        />
      )}
    </SafeAreaView>
  );
}
