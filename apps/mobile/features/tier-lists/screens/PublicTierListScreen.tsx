import { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAuth } from "@clerk/expo";
import { BackButton } from "@mobile/components/ui";
import { WorkImage } from "@mobile/components/anime-list/WorkImage";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useThemeColors } from "@mobile/lib/theme";
import type { ThemeColors } from "@mobile/lib/theme";
import {
  usePublicTierList,
  useSharedTierList,
  useToggleTierListLike,
} from "@mobile/features/tier-lists/usePublicTierLists";
import { useReportTierListFlow } from "@mobile/features/tier-lists/useReportTierListFlow";
import { TIER_KIND_LABELS } from "@mobile/features/tier-lists/useMergedTierLists";
import {
  tierLabelFontSize,
  tierLabelTextColor,
} from "@mobile/features/tier-lists/label";
import { DiscoverReportSheet } from "@mobile/components/hiroba/DiscoverReportSheet";
import type { SharedTierListResponse } from "@mobile/lib/queries/tierLists";
import type { ReportReason } from "@mobile/features/users/useModeration";

type PublicTierListDetail = NonNullable<
  ReturnType<typeof usePublicTierList>["data"]
>;
type PublicTierListItem = PublicTierListDetail["items"][number];
type TierListView = SharedTierListResponse;

/**
 * いいね・通報・所有者プロフィールへの遷移。共有リンク経由では出さない
 * （公開されていない Tier 表も共有でき、共有 API は id・userId を返さないため）。
 */
type SocialActions = {
  likedByMe: boolean;
  likeCount: number;
  isOwn: boolean;
  likePending: boolean;
  onPressOwner: () => void;
  onPressLike: () => void;
  onPressReport: () => void;
};

function NotFound() {
  const { t } = useTranslation();
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Text
        className="text-center text-muted"
        testID="public-tier-list-not-found"
      >
        {t("この Tier 表は表示できません")}
      </Text>
    </View>
  );
}

function Loading({ colors }: { colors: ThemeColors }) {
  return (
    <View className="flex-1 items-center justify-center">
      <ActivityIndicator color={colors.textMuted} />
    </View>
  );
}

function SocialRow({
  social,
  colors,
}: {
  social: SocialActions;
  colors: ThemeColors;
}) {
  const { t } = useTranslation();
  const { likedByMe, likeCount, isOwn, onPressLike, onPressReport } = social;
  const likeDisabled = isOwn || social.likePending;
  return (
    <View className="mt-3 flex-row items-center justify-between">
      <TouchableOpacity
        className="flex-row items-center gap-1.5 rounded-md px-1.5 py-1"
        onPress={onPressLike}
        disabled={likeDisabled}
        accessibilityRole="button"
        accessibilityLabel={likedByMe ? t("いいねを取り消す") : t("いいねする")}
        accessibilityState={{ disabled: likeDisabled }}
        testID="public-tier-list-like"
      >
        <Ionicons
          name={likedByMe ? "heart" : "heart-outline"}
          size={22}
          color={
            isOwn ? colors.border : likedByMe ? colors.danger : colors.textMuted
          }
        />
        <Text
          className={`text-base font-medium ${
            likedByMe ? "text-danger" : "text-secondary"
          }`}
        >
          {likeCount}
        </Text>
      </TouchableOpacity>
      {isOwn ? null : (
        <TouchableOpacity
          className="flex-row items-center gap-1 rounded-md px-2 py-1.5"
          onPress={onPressReport}
          accessibilityRole="button"
          accessibilityLabel={t("この Tier 表を通報")}
          testID="public-tier-list-report"
        >
          <Ionicons name="flag-outline" size={14} color={colors.textMuted} />
          <Text className="text-xs text-muted">{t("通報")}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function DetailHeader({
  data,
  social,
  colors,
}: {
  data: TierListView;
  social: SocialActions | null;
  colors: ThemeColors;
}) {
  const { t } = useTranslation();
  return (
    <View className="pb-4 pt-4">
      <Text className="text-xs text-muted">
        {t(TIER_KIND_LABELS[data.kind])} {t("Tier 表")}
        {data.kind === "character" && data.workTitle
          ? ` ・ ${data.workTitle}`
          : ""}
      </Text>
      <Text className="mt-1 text-xl font-bold text-foreground">
        {data.title}
      </Text>
      {data.description ? (
        <Text className="mt-1.5 text-sm text-secondary">
          {data.description}
        </Text>
      ) : null}
      {social ? (
        <TouchableOpacity
          className="mt-2 flex-row items-center"
          onPress={social.onPressOwner}
          accessibilityRole="button"
          accessibilityLabel={t("{{username}}のプロフィールを見る", {
            username: data.owner.username,
          })}
          testID="public-tier-list-owner"
        >
          <Text className="text-sm text-primary-text">
            {data.owner.username}
          </Text>
        </TouchableOpacity>
      ) : (
        <Text
          className="mt-2 text-sm text-secondary"
          testID="public-tier-list-owner"
        >
          {data.owner.username}
        </Text>
      )}
      {social ? <SocialRow social={social} colors={colors} /> : null}
    </View>
  );
}

function itemTitle(item: PublicTierListItem): string {
  return item.kind === "work" ? item.title : item.name;
}

function itemImageUrl(item: PublicTierListItem): string | null {
  return item.kind === "work" ? item.hostedImageUrl : item.imageUrl;
}

function itemKey(item: PublicTierListItem): string {
  return item.kind === "work"
    ? `work-${item.annictWorkId}`
    : `character-${item.annictCharacterId}`;
}

const ITEM_CARD_SIZE = 56;

function TierRowView({
  label,
  color,
  items,
}: {
  label: string;
  color: string;
  items: PublicTierListItem[];
}) {
  return (
    <View className="mb-1.5 flex-row" testID={`public-tier-list-row-${label}`}>
      <View
        className="w-14 items-center justify-center p-1"
        style={{ backgroundColor: color }}
      >
        <Text
          style={{
            fontSize: tierLabelFontSize(label, 14),
            color: tierLabelTextColor(color),
            fontWeight: "700",
            textAlign: "center",
          }}
          numberOfLines={3}
        >
          {label}
        </Text>
      </View>
      <View className="flex-1 flex-row flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 dark:bg-slate-800">
        {items.map((item) =>
          item.kind === "work" ? (
            <WorkDetailPressable
              key={itemKey(item)}
              work={{
                annictWorkId: item.annictWorkId,
                title: item.title,
                hostedImageUrl: item.hostedImageUrl,
              }}
              className="w-14 items-center"
            >
              <WorkImage
                uri={itemImageUrl(item)}
                style={{
                  width: ITEM_CARD_SIZE,
                  height: ITEM_CARD_SIZE,
                  borderRadius: 4,
                }}
                placeholder=<View
                  style={{
                    width: ITEM_CARD_SIZE,
                    height: ITEM_CARD_SIZE,
                    borderRadius: 4,
                  }}
                  className="bg-slate-200 dark:bg-slate-700"
                />
              />
              <Text
                className="mt-0.5 text-center text-[9px] leading-3 text-secondary"
                numberOfLines={2}
              >
                {itemTitle(item)}
              </Text>
            </WorkDetailPressable>
          ) : (
            <View key={itemKey(item)} style={{ width: ITEM_CARD_SIZE }}>
              <WorkImage
                uri={item.imageUrl}
                style={{
                  width: ITEM_CARD_SIZE,
                  height: ITEM_CARD_SIZE,
                  borderRadius: 4,
                }}
                placeholder=<View className="h-14 w-14 bg-slate-200 dark:bg-slate-700" />
              />
              <Text
                className="mt-0.5 text-center text-[9px] leading-3 text-secondary"
                numberOfLines={2}
              >
                {item.name}
              </Text>
            </View>
          ),
        )}
      </View>
    </View>
  );
}

function ScreenContent({
  isHidden,
  isLoading,
  data,
  social,
  colors,
}: {
  isHidden: boolean;
  isLoading: boolean;
  data: TierListView | undefined;
  social: SocialActions | null;
  colors: ThemeColors;
}) {
  const { t } = useTranslation();
  if (isHidden) {
    return <NotFound />;
  }
  if (isLoading || !data) {
    return <Loading colors={colors} />;
  }
  const seenItemKeys = new Set<string>();
  const displayItems = data.items.filter((item) => {
    const key = itemKey(item);
    if (seenItemKeys.has(key)) return false;
    seenItemKeys.add(key);
    return true;
  });
  return (
    <ScrollView
      className="w-full max-w-2xl self-center px-6"
      testID="public-tier-list-items"
    >
      <DetailHeader data={data} social={social} colors={colors} />
      <View className="pb-8">
        {data.tiers.map((tier) => (
          <TierRowView
            key={tier.key}
            label={tier.label}
            color={tier.color}
            items={displayItems.filter((item) => item.tierKey === tier.key)}
          />
        ))}
        {data.items.length === 0 ? (
          <Text className="py-8 text-center text-sm text-muted">
            {t("アイテムが登録されていません")}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

/** id は公開 Tier 表、token は共有リンク（/share/tier-lists/:token）から開くとき。 */
export type PublicTierListScreenParams = { id?: string; token?: string };

/**
 * 公開 Tier 表（id）か共有リンク（token）のどちらかを取得する。
 * TanStack Query はバックグラウンド再取得の失敗でも data を保持したまま
 * isError を立てる。一時的な再取得エラーで表示中の内容を消さないよう、
 * データがない・または 404 のときだけ隠す。
 */
function useTierListSource(params: PublicTierListScreenParams) {
  const idParam = params.id !== undefined ? Number(params.id) : NaN;
  const listId = Number.isFinite(idParam) && idParam > 0 ? idParam : null;
  const token = params.token ? params.token : null;
  const detail = usePublicTierList(token === null ? listId : null);
  const shared = useSharedTierList(token);
  const query = token === null ? detail : shared;
  const data: TierListView | undefined = query.data;
  const isHidden =
    (token === null && listId === null) ||
    (query.isError &&
      (!data ||
        (query.error instanceof ApiRequestError &&
          query.error.status === 404)));
  return {
    data,
    publicData: token === null ? detail.data : undefined,
    isHidden,
    isLoading: query.isLoading,
  };
}

/** 公開 Tier 表のいいね・通報・所有者プロフィールへの遷移。 */
function useSocialActions(publicData: PublicTierListDetail | undefined) {
  const { t } = useTranslation();
  const router = useRouter();
  const { userId } = useAuth();
  const toggleLike = useToggleTierListLike();
  const reportFlow = useReportTierListFlow();
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const isOwn = !!publicData && publicData.owner.userId === userId;

  const onPressLike = () => {
    if (!publicData || isOwn) return;
    toggleLike.mutate(
      { id: publicData.id, like: !publicData.likedByMe },
      {
        onError: (e) =>
          alert(
            t("いいねできませんでした"),
            e instanceof ApiRequestError
              ? t(e.message, { defaultValue: e.message })
              : t("いいねの更新に失敗しました"),
            {
              okLabel: "OK",
            },
          ),
      },
    );
  };

  const onSelectReason = (reason: ReportReason) => {
    setReportSheetOpen(false);
    if (!publicData) return;
    reportFlow.submit({
      id: publicData.id,
      ownerUserId: publicData.owner.userId,
      ownerUsername: publicData.owner.username,
      reason,
    });
  };

  const social: SocialActions | null = publicData
    ? {
        likedByMe: publicData.likedByMe,
        likeCount: publicData.likeCount,
        isOwn,
        likePending: toggleLike.isPending,
        onPressOwner: () =>
          router.push({
            pathname: "/user/[uid]",
            params: { uid: publicData.owner.userId },
          }),
        onPressLike,
        onPressReport: () => setReportSheetOpen(true),
      }
    : null;

  return {
    social,
    report: {
      visible: reportSheetOpen,
      pending: reportFlow.isPending,
      onSelect: onSelectReason,
      onClose: () => setReportSheetOpen(false),
    },
  };
}

export function PublicTierListScreen({
  params,
}: {
  params: PublicTierListScreenParams;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { data, publicData, isHidden, isLoading } = useTierListSource(params);
  const { social, report } = useSocialActions(publicData);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/(tabs)/hiroba");
  };

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["bottom"]}
    >
      <Stack.Screen
        options={{
          title: data?.title ?? t("Tier 表"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="public-tier-list-back"
            />
          ),
        }}
      />
      <ScreenContent
        isHidden={isHidden}
        isLoading={isLoading}
        data={data}
        social={social}
        colors={colors}
      />

      <DiscoverReportSheet
        visible={report.visible}
        pending={report.pending}
        title={t("この Tier 表を通報")}
        testIdPrefix="tier-list-report"
        onSelect={report.onSelect}
        onClose={report.onClose}
      />
    </SafeAreaView>
  );
}
