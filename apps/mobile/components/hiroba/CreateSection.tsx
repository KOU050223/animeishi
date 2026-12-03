import { useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useThemeColors } from "@/lib/theme";
import { featureFlags } from "@/lib/featureFlags";
import {
  useMergedTierLists,
  type MergedTierListItem,
} from "@/features/tier-lists/useMergedTierLists";
import { useWorkLists } from "@/features/work-lists/useWorkLists";
import { CharacterTierWorkPicker } from "@/features/tier-lists/components/CharacterTierWorkPicker";
import type { TierItem } from "@/features/tier-lists/types";

// 横スクロールは「最近作ったもの」の入口。「すべて見る」で全件管理する
// ハブ画面へ行けるため、先頭だけを出す。
const RAIL_MAX_ITEMS = 10;

const KIND_BADGE_STYLES: Record<MergedTierListItem["kind"], string> = {
  season:
    "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
  character: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
  custom: "bg-emerald-100 text-success-text dark:bg-emerald-950",
};

/**
 * ひろばタブの「つくる」セクション（issue #352）。
 *
 * 新規作成ボタン（作品 Tier・キャラ Tier・自由 Tier・作品リスト）のあとに
 * アニメ分析カード、自分が作った Tier 表・作品リストの横スクロールを置く。
 * 各カードは対応する編集画面へ、末尾の「すべて見る」は管理ハブ画面へ遷移する。
 */
export function CreateSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [pickerOpen, setPickerOpen] = useState(false);

  const mergedTierLists = useMergedTierLists();
  const workLists = useWorkLists();
  const tierItems = mergedTierLists.items.slice(0, RAIL_MAX_ITEMS);

  // ピッカーで選んだ作品でキャラクター tier 表を開く。
  const openCharacterTierList = (work: TierItem) => {
    setPickerOpen(false);
    router.push({
      pathname: "/tier-list",
      params: {
        kind: "character",
        workId: String(work.id),
        workTitle: work.title,
      },
    });
  };

  return (
    // 下端はネイティブのタブバーに潜り込むため、最後の要素がその下に
    // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
    <ScrollView
      className="flex-1"
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{
        paddingHorizontal: 16,
        // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
        paddingBottom: 32 + insets.bottom,
        paddingTop: 4,
      }}
    >
      <Text className="text-base font-semibold text-foreground">
        {t("新しく作る")}
      </Text>
      <View className="mt-3 flex-row gap-3">
        <CreateTile
          icon="trophy-outline"
          tint="indigo"
          label={t("作品 Tier")}
          sub={t("シーズンの作品を振り分け")}
          onPress={() => router.push("/tier-list")}
          testID="hiroba-create-work-tier"
        />
        {featureFlags.characterTierList ? (
          <CreateTile
            icon="people-outline"
            tint="rose"
            label={t("キャラ Tier")}
            sub={t("作品のキャラを並べる")}
            onPress={() => setPickerOpen(true)}
            testID="hiroba-create-character-tier"
          />
        ) : null}
      </View>
      <View className="mt-3 flex-row gap-3">
        {featureFlags.customTierList ? (
          <CreateTile
            icon="sparkles-outline"
            tint="emerald"
            label={t("自由 Tier")}
            sub={t("好きなテーマで作る")}
            onPress={() =>
              router.push({
                pathname: "/tier-list",
                params: { kind: "custom" },
              })
            }
            testID="hiroba-create-custom-tier"
          />
        ) : null}
        <CreateTile
          icon="list-outline"
          tint="amber"
          label={t("作品リスト")}
          sub={t("テーマ別リストを作る")}
          onPress={() => router.push("/work-list")}
          testID="hiroba-create-work-list"
        />
      </View>

      {/* アニメ分析カード。プロフィール下部の既存導線と同じ画面を開く。 */}
      <TouchableOpacity
        className="mt-6 rounded-xl border border-violet-200 bg-violet-50 p-4 dark:border-violet-800 dark:bg-violet-950"
        onPress={() => router.push("/analysis")}
        accessibilityRole="button"
        accessibilityLabel={t("AI 視聴傾向分析を開く")}
        testID="hiroba-analysis-card"
      >
        <View className="flex-row items-center gap-1.5">
          <Ionicons
            name="analytics-outline"
            size={16}
            color={colors.primaryText}
          />
          <Text className="text-base font-semibold text-violet-700 dark:text-violet-300">
            {t("AI 視聴傾向分析")}
          </Text>
        </View>
        <Text className="mt-1 text-sm text-violet-900/70 dark:text-violet-200/70">
          {t("視聴履歴をもとに、AI が傾向とおすすめを分析します")}
        </Text>
      </TouchableOpacity>

      <RailHeader
        title={t("Tier 表")}
        onSeeAll={() => router.push("/tier-lists")}
        seeAllTestID="hiroba-tier-rail-see-all"
      />
      <RailStatus
        isLoading={mergedTierLists.isLoading}
        isError={mergedTierLists.isError}
        isEmpty={tierItems.length === 0}
        emptyText={t("まだありません。上のボタンから作れます")}
      >
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-3"
          contentContainerClassName="gap-3"
          testID="hiroba-tier-rail"
          data={tierItems}
          keyExtractor={(item) => item.key}
          renderItem={({ item }) => (
            <TierRailCard
              item={item}
              onPress={() => router.push(tierItemHref(item))}
            />
          )}
        />
      </RailStatus>

      <RailHeader
        title={t("作品リスト")}
        onSeeAll={() => router.push("/work-lists")}
        seeAllTestID="hiroba-work-list-rail-see-all"
      />
      <RailStatus
        isLoading={workLists.isLoading}
        isError={workLists.isError}
        isEmpty={(workLists.data ?? []).length === 0}
        emptyText={t("まだありません。「作品リスト」から作れます")}
      >
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-3"
          contentContainerClassName="gap-3"
          testID="hiroba-work-list-rail"
          data={(workLists.data ?? []).slice(0, RAIL_MAX_ITEMS)}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <WorkListRailCard
              item={item}
              onPress={() =>
                router.push({
                  pathname: "/work-list",
                  params: { id: String(item.id) },
                })
              }
            />
          )}
        />
      </RailStatus>

      <CharacterTierWorkPicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={openCharacterTierList}
      />
    </ScrollView>
  );
}

// 横スクロールの読み込み中・失敗・空の表示。どれでもなければ children を出す。
function RailStatus({
  isLoading,
  isError,
  isEmpty,
  emptyText,
  children,
}: {
  isLoading: boolean;
  isError: boolean;
  isEmpty: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  if (isLoading) {
    return (
      <View className="items-center py-6">
        <ActivityIndicator color={colors.textMuted} />
      </View>
    );
  }
  if (isError) {
    return (
      <Text className="mt-3 text-sm text-muted">
        {t("一覧を取得できませんでした")}
      </Text>
    );
  }
  if (isEmpty) {
    return <Text className="mt-3 text-sm text-muted">{emptyText}</Text>;
  }
  return children;
}

const KIND_LABELS = {
  season: "シーズン",
  character: "キャラ",
  custom: "自由",
} as const satisfies Record<MergedTierListItem["kind"], string>;

function tierItemHref(item: MergedTierListItem) {
  if (item.kind === "season") {
    return {
      pathname: "/tier-list" as const,
      params: { season: item.season ?? "" },
    };
  }
  if (item.kind === "character") {
    return {
      pathname: "/tier-list" as const,
      params: {
        kind: "character",
        workId: String(item.annictWorkId ?? ""),
      },
    };
  }
  return {
    pathname: "/tier-list" as const,
    params: { kind: "custom", id: String(item.id) },
  };
}

function TierRailCard({
  item,
  onPress,
}: {
  item: MergedTierListItem;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const kindLabel = t(KIND_LABELS[item.kind]);
  const status = [
    item.shared ? t("リンク共有中") : null,
    item.isPublic ? t("ひろばに公開中") : null,
  ].filter(Boolean);
  return (
    <TouchableOpacity
      className="w-40 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("{{kind}}の Tier 表「{{title}}」を開く", {
        kind: kindLabel,
        title: item.title,
      })}
      testID={`hiroba-tier-item-${item.key}`}
    >
      <View className="self-start">
        <Text
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${KIND_BADGE_STYLES[item.kind]}`}
        >
          {kindLabel}
        </Text>
      </View>
      <Text
        className="mt-2 text-sm font-medium text-foreground"
        numberOfLines={2}
      >
        {item.title}
      </Text>
      {status.length > 0 ? (
        <Text className="mt-1 text-[11px] text-muted">
          {status.join(" ・ ")}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

type WorkListSummary = NonNullable<
  ReturnType<typeof useWorkLists>["data"]
>[number];

function WorkListRailCard({
  item,
  onPress,
}: {
  item: WorkListSummary;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      className="w-40 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("作品リスト「{{title}}」を開く", {
        title: item.title,
      })}
      testID={`hiroba-work-list-item-${item.id}`}
    >
      <Text className="text-sm font-medium text-foreground" numberOfLines={2}>
        {item.title}
      </Text>
      <Text className="mt-1 text-[11px] text-muted">
        {t("{{count}} 作品{{sharing}}", {
          count: item.itemCount,
          sharing: item.shareToken ? ` · ${t("共有中")}` : "",
        })}
      </Text>
    </TouchableOpacity>
  );
}

const TILE_TINTS = {
  indigo: {
    tile: "border-indigo-200 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950",
    label: "text-indigo-700 dark:text-indigo-300",
    sub: "text-indigo-900/70 dark:text-indigo-200/70",
  },
  rose: {
    tile: "border-rose-200 bg-rose-50 dark:border-rose-800 dark:bg-rose-950",
    label: "text-rose-700 dark:text-rose-300",
    sub: "text-rose-900/70 dark:text-rose-200/70",
  },
  emerald: {
    tile: "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950",
    label: "text-success-text",
    sub: "text-success-text",
  },
  amber: {
    tile: "border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950",
    label: "text-amber-700 dark:text-amber-300",
    sub: "text-amber-900/70 dark:text-amber-200/70",
  },
} as const;

function CreateTile({
  icon,
  tint,
  label,
  sub,
  onPress,
  testID,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  tint: keyof typeof TILE_TINTS;
  label: string;
  sub: string;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const styles = TILE_TINTS[tint];
  return (
    <TouchableOpacity
      className={`flex-1 rounded-xl border p-3.5 ${styles.tile}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("{{label}}を作る", { label })}
      testID={testID}
    >
      <View className="flex-row items-center gap-1.5">
        <Ionicons name={icon} size={15} color={colors.primaryText} />
        <Text className={`text-sm font-semibold ${styles.label}`}>{label}</Text>
      </View>
      <Text className={`mt-1 text-xs ${styles.sub}`}>{sub}</Text>
    </TouchableOpacity>
  );
}

function RailHeader({
  title,
  onSeeAll,
  seeAllTestID,
}: {
  title: string;
  onSeeAll: () => void;
  seeAllTestID: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="mt-8 flex-row items-baseline justify-between">
      <Text className="text-base font-semibold text-foreground">{title}</Text>
      <TouchableOpacity
        onPress={onSeeAll}
        accessibilityRole="button"
        accessibilityLabel={t("{{title}}をすべて見る", { title })}
        testID={seeAllTestID}
      >
        <Text className="text-sm font-medium text-primary-text">
          {t("すべて見る")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}
