import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { WorkDetailPressable } from "@mobile/components/anime-list/WorkDetailPressable";
import { WorkListReportSheet } from "@mobile/features/work-lists/components/WorkListReportSheet";
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useThemeColors } from "@mobile/lib/theme";
import type { ThemeColors } from "@mobile/lib/theme";
import {
  usePublicWorkList,
  useSharedWorkList,
  useToggleWorkListLike,
} from "@mobile/features/work-lists/useWorkLists";
import { useReportWorkListFlow } from "@mobile/features/work-lists/useReportWorkListFlow";
import type { SharedWorkListResponse } from "@mobile/lib/queries/workLists";
import type { ReportReason } from "@mobile/features/users/useModeration";

type PublicWorkListDetail = NonNullable<
  ReturnType<typeof usePublicWorkList>["data"]
>;
type PublicWorkListItem = PublicWorkListDetail["items"][number];
type WorkListView = SharedWorkListResponse;

/**
 * いいね・通報・所有者プロフィールへの遷移。共有リンク経由では出さない
 * （公開されていないリストも共有でき、共有 API は id・userId を返さないため）。
 */
type SocialActions = {
  data: PublicWorkListDetail;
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
        testID="public-work-list-not-found"
      >
        {t("この作品リストは表示できません")}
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

function LikeButton({
  data,
  isOwn,
  pending,
  colors,
  onPress,
}: {
  data: PublicWorkListDetail;
  isOwn: boolean;
  pending: boolean;
  colors: ThemeColors;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const disabled = isOwn || pending;
  return (
    <TouchableOpacity
      className="flex-row items-center gap-1.5 rounded-md px-1.5 py-1"
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={
        data.likedByMe ? t("いいねを取り消す") : t("いいねする")
      }
      accessibilityState={{ disabled }}
      testID="public-work-list-like"
    >
      <Ionicons
        name={data.likedByMe ? "heart" : "heart-outline"}
        size={22}
        color={
          isOwn
            ? colors.border
            : data.likedByMe
              ? colors.danger
              : colors.textMuted
        }
      />
      <Text
        className={`text-base font-medium ${
          data.likedByMe ? "text-danger" : "text-secondary"
        }`}
      >
        {data.likeCount}
      </Text>
    </TouchableOpacity>
  );
}

function ReportButton({
  colors,
  onPress,
}: {
  colors: ThemeColors;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      className="flex-row items-center gap-1 rounded-md px-2 py-1.5"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("このリストを通報")}
      testID="public-work-list-report"
    >
      <Ionicons name="flag-outline" size={14} color={colors.textMuted} />
      <Text className="text-xs text-muted">{t("通報")}</Text>
    </TouchableOpacity>
  );
}

function DetailHeader({
  data,
  social,
  colors,
}: {
  data: WorkListView;
  social: SocialActions | null;
  colors: ThemeColors;
}) {
  const { t } = useTranslation();
  return (
    <View className="pb-4 pt-4">
      <Text className="text-xl font-bold text-foreground">{data.title}</Text>
      {data.description ? (
        <Text className="mt-1.5 text-sm text-secondary">
          {data.description}
        </Text>
      ) : null}
      {social ? (
        <>
          <TouchableOpacity
            className="mt-2 flex-row items-center"
            onPress={social.onPressOwner}
            accessibilityRole="button"
            accessibilityLabel={t("{{username}}のプロフィールを見る", {
              username: data.owner.username,
            })}
            testID="public-work-list-owner"
          >
            <Text className="text-sm text-primary-text">
              {data.owner.username}
            </Text>
          </TouchableOpacity>
          <View className="mt-3 flex-row items-center justify-between">
            <LikeButton
              data={social.data}
              isOwn={social.isOwn}
              pending={social.likePending}
              colors={colors}
              onPress={social.onPressLike}
            />
            {social.isOwn ? null : (
              <ReportButton colors={colors} onPress={social.onPressReport} />
            )}
          </View>
        </>
      ) : (
        <Text
          className="mt-2 text-sm text-secondary"
          testID="public-work-list-owner"
        >
          {data.owner.username}
        </Text>
      )}
    </View>
  );
}

function WorkItemRow({
  item,
  index,
}: {
  item: PublicWorkListItem;
  index: number;
}) {
  return (
    <WorkDetailPressable
      work={item}
      className="mb-2 flex-row items-center gap-3 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700"
      testID={`public-work-list-item-${item.annictWorkId}`}
    >
      <Text className="w-6 text-center text-xs text-muted">{index + 1}</Text>
      <WorkThumbnail
        uri={item.hostedImageUrl}
        title={item.title}
        width={40}
        height={56}
      />
      <Text
        className="flex-1 text-sm font-medium text-foreground"
        numberOfLines={2}
      >
        {item.title}
      </Text>
    </WorkDetailPressable>
  );
}

/** id は公開リスト、token は共有リンク（/share/work-lists/:token）から開くとき。 */
export type PublicWorkListScreenParams = { id?: string; token?: string };

/** 公開リスト（id）か共有リンク（token）のどちらかを取得する。 */
function useWorkListSource(params: PublicWorkListScreenParams) {
  const idParam = params.id !== undefined ? Number(params.id) : NaN;
  const listId = Number.isFinite(idParam) && idParam > 0 ? idParam : null;
  const token = params.token ? params.token : null;
  const detail = usePublicWorkList(token === null ? listId : null);
  const shared = useSharedWorkList(token);
  const query = token === null ? detail : shared;
  const data: WorkListView | undefined = query.data;
  return {
    data,
    publicData: token === null ? detail.data : undefined,
    isHidden: (token === null && listId === null) || query.isError,
    isLoading: query.isLoading,
  };
}

/** 公開リストのいいね・通報・所有者プロフィールへの遷移。 */
function useSocialActions(publicData: PublicWorkListDetail | undefined) {
  const { t } = useTranslation();
  const router = useRouter();
  const { userId } = useAuth();
  const toggleLike = useToggleWorkListLike();
  const reportFlow = useReportWorkListFlow();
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
        data: publicData,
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

function ListBody({
  data,
  isHidden,
  isLoading,
  social,
  colors,
}: {
  data: WorkListView | undefined;
  isHidden: boolean;
  isLoading: boolean;
  social: SocialActions | null;
  colors: ThemeColors;
}) {
  const { t } = useTranslation();
  if (isHidden) return <NotFound />;
  if (isLoading || !data) return <Loading colors={colors} />;
  return (
    <FlatList
      className="w-full max-w-2xl self-center px-6"
      data={data.items}
      keyExtractor={(item) => String(item.annictWorkId)}
      testID="public-work-list-items"
      ListHeaderComponent=<DetailHeader
        data={data}
        social={social}
        colors={colors}
      />
      renderItem={({ item, index }) => (
        <WorkItemRow item={item} index={index} />
      )}
      ListEmptyComponent={
        <Text className="py-8 text-center text-sm text-muted">
          {t("作品が登録されていません")}
        </Text>
      }
    />
  );
}

export function PublicWorkListScreen({
  params,
}: {
  params: PublicWorkListScreenParams;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { data, publicData, isHidden, isLoading } = useWorkListSource(params);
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
          title: data?.title ?? t("作品リスト"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="public-work-list-back"
            />
          ),
        }}
      />
      <ListBody
        data={data}
        isHidden={isHidden}
        isLoading={isLoading}
        social={social}
        colors={colors}
      />

      <WorkListReportSheet
        visible={report.visible}
        pending={report.pending}
        onSelect={report.onSelect}
        onClose={report.onClose}
      />
    </SafeAreaView>
  );
}
