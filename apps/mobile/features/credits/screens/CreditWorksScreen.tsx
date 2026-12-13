import {
  ActivityIndicator,
  FlatList,
  Linking,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Stack } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import { formatYearSeason } from "@mobile/components/anime-list/animeListUtils";
import { useThemeColors } from "@mobile/lib/theme";
import {
  creditQueries,
  type CreditKind,
  type CreditWork,
} from "@mobile/lib/queries/credits";

function annictUrl(kind: CreditKind, annictId: number): string {
  return kind === "organization"
    ? `https://annict.com/organizations/${annictId}`
    : `https://annict.com/people/${annictId}`;
}

function seasonOnly(seasonName: string | null): string | null {
  return seasonName?.includes("-")
    ? (seasonName.split("-")[1] ?? null)
    : seasonName;
}

function WorkRow({ item }: { item: CreditWork }) {
  const { t } = useTranslation();
  const season = formatYearSeason(
    item.seasonYear,
    seasonOnly(item.seasonName),
    t,
  );
  const credit = [
    ...item.roles,
    ...item.characters.map((name) => t("{{name}} 役", { name })),
  ].join("・");
  return (
    <WorkDetailPressable
      work={item}
      className="mb-2 flex-row items-center gap-3 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700"
      testID={`credit-works-item-${item.annictWorkId}`}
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
        {season ? (
          <Text className="mt-0.5 text-xs text-muted">{season}</Text>
        ) : null}
        {credit ? (
          <Text className="mt-0.5 text-xs text-secondary" numberOfLines={2}>
            {credit}
          </Text>
        ) : null}
      </View>
    </WorkDetailPressable>
  );
}

function AnnictLink({
  kind,
  annictId,
}: {
  kind: CreditKind;
  annictId: number;
}) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      onPress={() => void Linking.openURL(annictUrl(kind, annictId))}
      accessibilityRole="link"
      accessibilityLabel={t("Annict で見る")}
      className="self-start py-3"
      testID="credit-works-annict-link"
    >
      <Text className="text-sm font-semibold text-primary-text">
        {t("Annict で見る")}
      </Text>
    </TouchableOpacity>
  );
}

export function CreditWorksScreen({
  kind,
  annictId,
  name,
}: {
  kind: CreditKind;
  annictId: number | null;
  name: string | null;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const query = useInfiniteQuery({
    ...creditQueries.works.query({ kind, annictId: annictId ?? 0 }),
    enabled: annictId !== null,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const title = query.data?.pages[0]?.name ?? name ?? t("作品一覧");

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["bottom"]}
    >
      <Stack.Screen options={{ title }} />
      {annictId === null || query.isError ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-center text-muted" testID="credit-works-error">
            {t("作品一覧を表示できませんでした")}
          </Text>
        </View>
      ) : query.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : (
        <FlatList
          className="w-full max-w-2xl self-center px-6"
          data={items}
          keyExtractor={(item) => String(item.annictWorkId)}
          testID="credit-works-items"
          ListHeaderComponent=<AnnictLink kind={kind} annictId={annictId} />
          renderItem={({ item }) => <WorkRow item={item} />}
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) {
              void query.fetchNextPage();
            }
          }}
          ListFooterComponent={
            query.isFetchingNextPage ? (
              <ActivityIndicator
                color={colors.textMuted}
                style={{ marginVertical: 12 }}
              />
            ) : undefined
          }
          ListEmptyComponent={
            <Text
              className="py-8 text-center text-sm text-muted"
              testID="credit-works-empty"
            >
              {t(
                "まだ作品を取り込めていません。Annict のページで確認できます。",
              )}
            </Text>
          }
        />
      )}
    </SafeAreaView>
  );
}
