import { useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Text } from "@mobile/components/ui";
import { PcPageContainer } from "@mobile/components/layout/PageContainer";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useThemeColors } from "@mobile/lib/theme";
import { featureFlags } from "@mobile/lib/featureFlags";
import {
  useMergedTierLists,
  type MergedTierListItem,
} from "@mobile/features/tier-lists/useMergedTierLists";
import { useWorkLists } from "@mobile/features/work-lists/useWorkLists";
import { CharacterTierWorkPicker } from "@mobile/features/tier-lists/components/CharacterTierWorkPicker";
import type { TierItem } from "@mobile/features/tier-lists/types";

const PREVIEW_MAX_ITEMS = 3;

type CreateTileConfig = {
  key: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  sub: string;
  onPress: () => void;
  testID: string;
};

export function CreateSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showSidebar } = useResponsiveLayout();
  const [pickerOpen, setPickerOpen] = useState(false);

  const mergedTierLists = useMergedTierLists();
  const workLists = useWorkLists();
  const tierItems = mergedTierLists.items.slice(0, PREVIEW_MAX_ITEMS);
  const allWorkLists = workLists.data ?? [];
  const workListItems = allWorkLists.slice(0, PREVIEW_MAX_ITEMS);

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

  const hasExtraTierKinds =
    featureFlags.characterTierList || featureFlags.customTierList;
  const tiles: CreateTileConfig[] = [
    {
      key: "work-tier",
      icon: "trophy-outline",
      label: hasExtraTierKinds ? t("作品 Tier") : t("Tier 表"),
      sub: t("今期の作品をランク分け"),
      onPress: () => router.push("/tier-list"),
      testID: "hiroba-create-work-tier",
    },
    ...(featureFlags.characterTierList
      ? [
          {
            key: "character-tier",
            icon: "people-outline" as const,
            label: t("キャラ Tier"),
            sub: t("作品のキャラを並べる"),
            onPress: () => setPickerOpen(true),
            testID: "hiroba-create-character-tier",
          },
        ]
      : []),
    ...(featureFlags.customTierList
      ? [
          {
            key: "custom-tier",
            icon: "sparkles-outline" as const,
            label: t("自由 Tier"),
            sub: t("好きなテーマで作る"),
            onPress: () =>
              router.push({
                pathname: "/tier-list",
                params: { kind: "custom" },
              }),
            testID: "hiroba-create-custom-tier",
          },
        ]
      : []),
    {
      key: "work-list",
      icon: "list-outline",
      label: t("作品リスト"),
      sub: t("テーマで作品を集める"),
      onPress: () => router.push("/work-list"),
      testID: "hiroba-create-work-list",
    },
  ];

  const tileRows: CreateTileConfig[][] = [];
  for (let i = 0; i < tiles.length; i += 2) {
    tileRows.push(tiles.slice(i, i + 2));
  }

  const content = (
    <>
      <View className="gap-3">
        {tileRows.map((row) => (
          <View
            key={row.map((tile) => tile.key).join("-")}
            className="flex-row gap-3"
          >
            {row.map((tile) => (
              <CreateTile
                key={tile.key}
                icon={tile.icon}
                label={tile.label}
                sub={tile.sub}
                onPress={tile.onPress}
                testID={tile.testID}
              />
            ))}
            {row.length === 1 ? <View className="flex-1" /> : null}
          </View>
        ))}
      </View>

      <SectionHeader
        title={t("自分の Tier 表")}
        totalCount={
          mergedTierLists.isLoading || mergedTierLists.isError
            ? null
            : mergedTierLists.items.length
        }
        onSeeAll={() => router.push("/tier-lists")}
        seeAllTestID="hiroba-tier-rail-see-all"
      />
      <SectionListCard
        isLoading={mergedTierLists.isLoading}
        isError={mergedTierLists.isError}
        isEmpty={tierItems.length === 0}
        emptyText={t("まだありません。上のボタンから作れます")}
        testID="hiroba-tier-rail"
      >
        {tierItems.map((item, index) => (
          <TierListRow
            key={item.key}
            item={item}
            isLast={index === tierItems.length - 1}
            onPress={() => router.push(tierItemHref(item))}
          />
        ))}
      </SectionListCard>

      <SectionHeader
        title={t("自分の作品リスト")}
        totalCount={
          workLists.isLoading || workLists.isError || workLists.data == null
            ? null
            : allWorkLists.length
        }
        onSeeAll={() => router.push("/work-lists")}
        seeAllTestID="hiroba-work-list-rail-see-all"
      />
      <SectionListCard
        isLoading={workLists.isLoading}
        isError={workLists.isError}
        isEmpty={workListItems.length === 0}
        emptyText={t("まだありません。「作品リスト」から作れます")}
        testID="hiroba-work-list-rail"
      >
        {workListItems.map((item, index) => (
          <WorkListRow
            key={item.id}
            item={item}
            isLast={index === workListItems.length - 1}
            onPress={() =>
              router.push({
                pathname: "/work-list",
                params: { id: String(item.id) },
              })
            }
          />
        ))}
      </SectionListCard>
    </>
  );

  return (
    <ScrollView
      className="flex-1"
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{
        paddingHorizontal: showSidebar ? 0 : 16,
        // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
        paddingBottom: 32 + insets.bottom,
        paddingTop: showSidebar ? 8 : 12,
      }}
    >
      {showSidebar ? <PcPageContainer>{content}</PcPageContainer> : content}

      <CharacterTierWorkPicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={openCharacterTierList}
      />
    </ScrollView>
  );
}

function SectionListCard({
  isLoading,
  isError,
  isEmpty,
  emptyText,
  testID,
  children,
}: {
  isLoading: boolean;
  isError: boolean;
  isEmpty: boolean;
  emptyText: string;
  testID: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <View
      className="mt-3 overflow-hidden rounded-sheet border border-border bg-surface"
      testID={testID}
    >
      {isLoading ? (
        <View className="items-center py-6">
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : isError ? (
        <Text variant="subhead" tone="muted" className="px-4 py-5 text-center">
          {t("一覧を取得できませんでした")}
        </Text>
      ) : isEmpty ? (
        <Text variant="subhead" tone="muted" className="px-4 py-5 text-center">
          {emptyText}
        </Text>
      ) : (
        children
      )}
    </View>
  );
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

function VisibilityIndicator({
  isPublic,
  shared,
}: {
  isPublic: boolean;
  shared: boolean;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const iconName: ComponentProps<typeof Ionicons>["name"] = isPublic
    ? "globe-outline"
    : shared
      ? "link-outline"
      : "lock-closed-outline";
  const label = isPublic ? t("公開") : shared ? t("リンク共有") : t("非公開");

  return (
    <View className="flex-row items-center gap-1">
      <Ionicons name={iconName} size={13} color={colors.textMuted} />
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

function TierListRow({
  item,
  isLast,
  onPress,
}: {
  item: MergedTierListItem;
  isLast: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const kindLabel = t(KIND_LABELS[item.kind]);
  const countLabel =
    item.kind === "character"
      ? t("{{count}} キャラ", { count: item.itemCount })
      : t("{{count}} 作品", { count: item.itemCount });

  return (
    <Pressable
      className={`flex-row items-center gap-3 px-4 py-3${
        isLast ? "" : " border-b border-border-muted"
      }`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("{{kind}}の Tier 表「{{title}}」を開く", {
        kind: kindLabel,
        title: item.title,
      })}
      testID={`hiroba-tier-item-${item.key}`}
    >
      <View className="flex-1 gap-0.5">
        <Text variant="subtitle" numberOfLines={1}>
          {item.title}
        </Text>
        <View className="flex-row items-center gap-2.5">
          <Text variant="subhead" tone="muted">
            {countLabel}
          </Text>
          <VisibilityIndicator isPublic={item.isPublic} shared={item.shared} />
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

type WorkListSummary = NonNullable<
  ReturnType<typeof useWorkLists>["data"]
>[number];

function WorkListRow({
  item,
  isLast,
  onPress,
}: {
  item: WorkListSummary;
  isLast: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <Pressable
      className={`flex-row items-center gap-3 px-4 py-3${
        isLast ? "" : " border-b border-border-muted"
      }`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("作品リスト「{{title}}」を開く", {
        title: item.title,
      })}
      testID={`hiroba-work-list-item-${item.id}`}
    >
      <View className="flex-1 gap-0.5">
        <Text variant="subtitle" numberOfLines={1}>
          {item.title}
        </Text>
        <View className="flex-row items-center gap-2.5">
          <Text variant="subhead" tone="muted">
            {t("{{count}} 作品", { count: item.itemCount })}
          </Text>
          <VisibilityIndicator
            isPublic={item.isPublic}
            shared={item.shareToken != null}
          />
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

function CreateTile({
  icon,
  label,
  sub,
  onPress,
  testID,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  sub: string;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      className="flex-1 gap-2.5 rounded-sheet border border-border bg-surface p-4"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("{{label}}を作る", { label })}
      testID={testID}
    >
      <View className="flex-row items-center justify-between">
        <View className="h-9 w-9 items-center justify-center">
          <Ionicons name={icon} size={20} color={colors.primary} />
        </View>
        <Ionicons name="add" size={20} color={colors.textMuted} />
      </View>
      <View className="gap-0.5">
        <Text variant="subtitle">{label}</Text>
        <Text variant="subhead" tone="muted">
          {sub}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function SectionHeader({
  title,
  totalCount,
  onSeeAll,
  seeAllTestID,
}: {
  title: string;
  totalCount: number | null;
  onSeeAll: () => void;
  seeAllTestID: string;
}) {
  const { t } = useTranslation();
  const moreLabel =
    totalCount != null && totalCount > 0
      ? t("すべて（{{count}}）", { count: totalCount })
      : t("すべて");
  return (
    <View className="mt-6 flex-row items-baseline justify-between">
      <Text variant="title">{title}</Text>
      <Pressable
        onPress={onSeeAll}
        accessibilityRole="button"
        accessibilityLabel={t("{{title}}をすべて見る", { title })}
        hitSlop={8}
        testID={seeAllTestID}
      >
        <Text variant="body" tone="primary" className="font-medium">
          {moreLabel}
        </Text>
      </Pressable>
    </View>
  );
}
