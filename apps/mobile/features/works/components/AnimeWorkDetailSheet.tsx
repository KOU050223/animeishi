import { useEffect, useRef, useState } from "react";
import {
  Linking,
  ScrollView,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useAuth } from "@clerk/expo";
import { useLatestOperation } from "@mobile/lib/useLatestOperation";
import Ionicons from "@expo/vector-icons/Ionicons";
import { usePathname, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import { useThemeColors } from "@mobile/lib/theme";
import { radius } from "@mobile/lib/theme/radius";
import { useWorkDetail } from "@mobile/features/works/useWorkDetail";
import {
  useWorkStatus,
  type SaveFeedbackState,
} from "@mobile/features/watch-history/useWorkStatus";
import {
  WATCH_STATUS_LABELS,
  type WatchState,
} from "@mobile/features/watch-history/watchStatusLabels";
import {
  useRecordEpisode,
  useUnrecordEpisode,
  useWorkEpisodes,
} from "@mobile/features/works/useWorkEpisodes";
import {
  useWatchedStampTrigger,
  WatchedStampOverlay,
} from "@mobile/features/watch-history/components/watched-stamp";
import type {
  EpisodeRecordError,
  WorkEpisode,
} from "@mobile/features/works/useWorkEpisodes";
import { episodeLabel } from "@mobile/features/works/episodeLabel";
import {
  useDeleteWorkRating,
  useUpsertWorkRating,
  useWorkRating,
  WORK_RATING_LABELS,
} from "@mobile/features/work-ratings/useWorkRating";
import type {
  WorkRating,
  WorkRatingError,
} from "@mobile/features/work-ratings/useWorkRating";
import {
  loadWorkRatingHintSeen,
  markWorkRatingHintSeen,
} from "@mobile/features/work-ratings/workRatingHint";
import { alert } from "@mobile/lib/dialog";
import {
  useAnnictConnection,
  useAnnictTokenErrorPrompt,
} from "@mobile/features/annict";
import { AnnictSoftGate } from "@mobile/features/annict/components/AnnictSoftGate";
import { trackEvent } from "@mobile/lib/events";
import {
  guestBrowseReturnPath,
  savePendingReturn,
} from "@mobile/features/auth/guestCta";
import { featureFlags } from "@mobile/lib/featureFlags";
import { trackEventAttributes } from "@animeishi/observability";
import { Skeleton, SkeletonGroup } from "@mobile/components/ui/Skeleton";
import { AddToWorkListSheet } from "@mobile/features/work-lists/components";
import { buildDanimeWorkSearchUrl } from "@mobile/features/import/workSearchUrl";
import { AnimePoster } from "./AnimePoster";
import {
  DetailLink,
  SectionTitle,
  WorkDetailHeader,
  WorkDetailInfo,
  WorkDetailTitleBlock,
} from "./WorkDetailInfo";
import {
  annictWorkUrl,
  creditWorksHref,
  seasonListHref,
  workMediaLabel,
} from "./workDetailFormat";
import type { CreditTarget, WorkDetailSheetTarget } from "./workDetailFormat";
import { useAnimeListPalette } from "./animeListStyles";

const WATCH_STATUSES = Object.keys(WATCH_STATUS_LABELS) as WatchState[];

const WORK_RATINGS: WorkRating[] = ["bad", "good", "great"];

const WORK_DETAIL_DIALOG_MAX_WIDTH = 880;
const WORK_DETAIL_DIALOG_MAX_HEIGHT = 760;

function computeDialogMetrics(windowHeight: number, isDesktop: boolean) {
  const dialogMaxHeight = Math.min(
    Math.round(windowHeight * 0.85),
    WORK_DETAIL_DIALOG_MAX_HEIGHT,
  );
  const posterColumnWidth = isDesktop ? 288 : 232;
  const posterWidth = isDesktop ? 240 : 184;
  // 画面高さが低いウィンドウでも左列（ポスター + 作品ページボタン + 上下余白）が
  // 見切れないよう、ポスター高さをダイアログ最大高さに応じて抑える。
  const posterHeight = Math.min(
    Math.round((posterWidth * 4) / 3),
    Math.max(160, dialogMaxHeight - 136),
  );
  return { dialogMaxHeight, posterColumnWidth, posterWidth, posterHeight };
}

export type { WorkDetailSheetTarget } from "./workDetailFormat";

export function AnimeWorkDetailSheet({
  work,
  onClose,
  isFavorite,
  onToggleFavorite,
  isTogglingFavorite,
  onOpenCharacterTierList,
}: {
  work: WorkDetailSheetTarget | null;
  onClose: () => void;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  isTogglingFavorite: boolean;
  onOpenCharacterTierList: (work: WorkDetailSheetTarget) => void;
}) {
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { height } = useWindowDimensions();
  const { isTablet, isDesktop } = useResponsiveLayout();
  const { t } = useTranslation();
  const detail = useWorkDetail(work?.annictWorkId ?? null);
  const { isConnected, isLoading: isConnectionLoading } = useAnnictConnection();
  const promptAnnictTokenError = useAnnictTokenErrorPrompt("work_detail_sheet");

  const [listTarget, setListTarget] = useState<WorkDetailSheetTarget | null>(
    null,
  );
  const pendingListTarget = useRef<WorkDetailSheetTarget | null>(null);
  useEffect(() => {
    if (work != null) pendingListTarget.current = null;
  }, [work]);
  const status = useWorkStatus({
    workId: work?.annictWorkId ?? null,
    serverState: detail.data?.work?.state,
    serverStateKnown: detail.data != null,
    serverStateUpdatedAt: detail.dataUpdatedAt,
    onTokenError: promptAnnictTokenError,
  });
  const watchedStamp = useWatchedStampTrigger({
    currentState: status.currentState,
    feedback: status.feedback,
    resetKey: work?.annictWorkId ?? null,
  });

  function selectStatus(state: WatchState) {
    watchedStamp.markStatusSelection(state, status.currentState);
    status.selectStatus(state);
  }

  function openCharacterTierList() {
    if (!work) return;
    onClose();
    onOpenCharacterTierList(work);
  }

  function openPublicSeasonList(seasonParam: string) {
    onClose();
    router.push({
      pathname: "/season/[season]",
      params: { season: seasonParam },
    });
  }

  function openSeasonList(seasonParam: string) {
    onClose();
    router.push(seasonListHref(seasonParam));
  }

  function openCredit(target: CreditTarget) {
    onClose();
    router.push(creditWorksHref(target));
  }

  function openWorkPage() {
    if (!work) return;
    onClose();
    router.push({
      pathname: "/work/[id]",
      params: { id: String(work.annictWorkId) },
    });
  }

  const detailWork = detail.data?.work;
  const mediaLabel = workMediaLabel(detailWork?.media, t);
  const isDialogLayout = isTablet;
  const dialogMetrics = computeDialogMetrics(height, isDesktop);

  const signedInSections = work ? (
    <>
      <WorkStatusArea
        isConnectionLoading={isConnectionLoading}
        isConnected={isConnected}
        currentState={status.currentState}
        disabled={status.isSaving}
        onSelect={selectStatus}
        feedback={status.feedback}
      />
      <RatingSection
        work={work}
        isWatched={status.currentState === "WATCHED"}
      />

      {isConnected ? (
        <EpisodeSection
          work={work}
          isWatched={status.currentState === "WATCHED"}
          onTokenError={promptAnnictTokenError}
          onEpisodesRecorded={status.handleEpisodesRecorded}
        />
      ) : null}
      <ActionRow
        title={work.title}
        isFavorite={isFavorite}
        isTogglingFavorite={isTogglingFavorite}
        onToggleFavorite={onToggleFavorite}
        onOpenCharacterTierList={openCharacterTierList}
      />
      <WorkLinkRow
        title={work.title}
        onAddToList={() => {
          pendingListTarget.current = work;
          onClose();
        }}
      />
      <WorkDetailInfo detail={detail} onOpenCredit={openCredit} />
    </>
  ) : null;

  return (
    <>
      <BottomSheet
        visible={work != null}
        onClose={onClose}
        onClosed={() => {
          if (pendingListTarget.current) {
            setListTarget(pendingListTarget.current);
            pendingListTarget.current = null;
          }
        }}
        scrimAccessibilityLabel={t("背景をタップして作品詳細を閉じる")}
        closeButtonAccessibilityLabel={t("作品詳細を閉じる")}
        webPresentation={isDialogLayout ? "dialog" : "sheet"}
        webDialogMaxWidth={WORK_DETAIL_DIALOG_MAX_WIDTH}
        testID="anime-work-detail-sheet"
        snapPoints={[{ fraction: 0.8 }, "full"]}
      >
        {work && isDialogLayout ? (
          <View
            className="flex-row"
            style={{ maxHeight: dialogMetrics.dialogMaxHeight }}
            testID="work-detail-dialog-layout"
          >
            <View
              className="shrink-0 items-center gap-4 border-r border-border bg-background-muted p-6"
              style={{ width: dialogMetrics.posterColumnWidth }}
              testID="work-detail-dialog-poster-column"
            >
              <AnimePoster
                uri={work.hostedImageUrl}
                title={work.title}
                width={dialogMetrics.posterWidth}
                height={dialogMetrics.posterHeight}
                borderRadius={radius.media}
              />
              {isSignedIn && work.annictWorkId ? (
                <View className="w-full">
                  <WorkPageLink work={work} onOpen={openWorkPage} />
                </View>
              ) : null}
            </View>
            <ScrollView
              className="flex-1 min-w-0"
              style={{ maxHeight: dialogMetrics.dialogMaxHeight }}
              testID="work-detail-dialog-info-scroll"
            >
              <View
                className={
                  isDesktop ? "px-7 pt-7 pb-8 gap-5" : "px-6 pt-6 pb-8 gap-5"
                }
                testID="work-detail-dialog-info-column"
              >
                <WorkDetailTitleBlock
                  work={work}
                  mediaLabel={isSignedIn ? mediaLabel : null}
                  onOpenSeasonList={
                    isSignedIn ? openSeasonList : openPublicSeasonList
                  }
                  variant="dialog"
                />
                {isSignedIn ? (
                  signedInSections
                ) : (
                  <GuestWorkDetailActions work={work} onClose={onClose} />
                )}
              </View>
            </ScrollView>
            {isSignedIn ? (
              <DetailWatchedStamp
                trigger={watchedStamp.trigger}
                onDone={watchedStamp.complete}
              />
            ) : null}
          </View>
        ) : work && !isSignedIn ? (
          <ScrollView style={{ maxHeight: height * 0.8 }}>
            <View className="px-6 pt-6 pb-10 gap-5">
              <WorkDetailHeader
                work={work}
                mediaLabel={null}
                onOpenSeasonList={openPublicSeasonList}
              />
              <GuestWorkDetailActions work={work} onClose={onClose} />
            </View>
          </ScrollView>
        ) : work ? (
          <View>
            <ScrollView style={{ maxHeight: height * 0.8 }}>
              <View className="px-6 pt-6 pb-10 gap-5">
                <WorkDetailHeader
                  work={work}
                  mediaLabel={mediaLabel}
                  onOpenSeasonList={openSeasonList}
                />
                {work.annictWorkId ? (
                  <WorkPageLink work={work} onOpen={openWorkPage} />
                ) : null}
                {signedInSections}
              </View>
            </ScrollView>
            <DetailWatchedStamp
              trigger={watchedStamp.trigger}
              onDone={watchedStamp.complete}
            />
          </View>
        ) : null}
      </BottomSheet>
      {listTarget ? (
        <AddToWorkListSheet
          work={{
            annictWorkId: listTarget.annictWorkId,
            title: listTarget.title,
          }}
          onClose={() => setListTarget(null)}
        />
      ) : null}
    </>
  );
}

function DetailWatchedStamp({
  trigger,
  onDone,
}: {
  trigger: number;
  onDone: () => void;
}) {
  if (trigger === 0) return null;
  return (
    <WatchedStampOverlay
      key={trigger}
      onDone={onDone}
      testID="work-detail-watched-stamp"
    />
  );
}

function GuestWorkDetailActions({
  work,
  onClose,
}: {
  work: WorkDetailSheetTarget;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const router = useRouter();
  const pathname = usePathname();

  function signIn() {
    trackEvent("guest_cta_tap", { source: "work_detail" });
    const returnPath = guestBrowseReturnPath(pathname);
    if (returnPath) void savePendingReturn(returnPath);
    onClose();
    router.push("/(auth)/sign-in");
  }

  return (
    <>
      <View className="gap-3">
        {work.annictWorkId ? (
          <DetailLink
            label={t("Annict で見る")}
            url={annictWorkUrl(work.annictWorkId)}
            color={colors.primaryText}
          />
        ) : null}
        <DanimeSearchButton title={work.title} />
      </View>
      <View
        className="gap-3 rounded-lg bg-primary-soft p-4"
        testID="work-detail-guest-prompt"
      >
        <Text className="text-center text-sm text-secondary">
          {t("ログインすると視聴記録やリストへの追加ができます")}
        </Text>
        <TouchableOpacity
          className="items-center rounded-lg bg-primary py-3"
          onPress={signIn}
          accessibilityRole="button"
          accessibilityLabel={t("ログインする")}
          testID="work-detail-guest-sign-in"
        >
          <Text className="text-sm font-semibold text-white">
            {t("ログインする")}
          </Text>
        </TouchableOpacity>
      </View>
    </>
  );
}

function WorkPageLink({
  work,
  onOpen,
}: {
  work: WorkDetailSheetTarget;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      className="flex-row items-center justify-center gap-1.5 rounded-lg bg-primary py-3"
      onPress={onOpen}
      accessibilityRole="link"
      accessibilityLabel={t("{{title}}の作品ページを見る", {
        title: work.title,
      })}
      testID="work-detail-open-page"
    >
      <Text className="text-sm font-semibold text-white">
        {t("作品ページを見る")}
      </Text>
      <Ionicons name="chevron-forward" size={16} color="#ffffff" />
    </TouchableOpacity>
  );
}

function WorkStatusArea({
  isConnectionLoading,
  isConnected,
  currentState,
  disabled,
  onSelect,
  feedback,
}: {
  isConnectionLoading: boolean;
  isConnected: boolean;
  currentState: WatchState | null;
  disabled: boolean;
  onSelect: (state: WatchState) => void;
  feedback: SaveFeedbackState | null;
}) {
  if (isConnectionLoading) {
    return (
      <StatusSectionFrame>
        <SkeletonGroup testID="work-detail-status-skeleton">
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-2">
              {WATCH_STATUSES.map((s) => (
                <Skeleton key={s} className="h-9 w-16 rounded-full" />
              ))}
            </View>
          </ScrollView>
        </SkeletonGroup>
      </StatusSectionFrame>
    );
  }
  if (!isConnected) {
    return (
      <StatusSectionFrame>
        <AnnictSoftGate
          variant="compact"
          description="視聴ステータスの変更には Annict との連携が必要です。連携すると視聴記録を残せます。"
          surface="work_detail_sheet"
          testID="work-detail-status-gate"
        />
      </StatusSectionFrame>
    );
  }
  return (
    <StatusSection
      currentState={currentState}
      disabled={disabled}
      onSelect={onSelect}
      feedback={feedback}
    />
  );
}

function WorkLinkRow({
  title,
  onAddToList,
}: {
  title: string;
  onAddToList: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row gap-3">
      <TouchableOpacity
        className="flex-1 items-center rounded-lg bg-primary-soft py-2.5"
        onPress={onAddToList}
        accessibilityRole="button"
        accessibilityLabel={t("{{title}}をリストに追加", {
          title,
        })}
        testID="work-detail-add-to-list"
      >
        <Text className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
          {t("リストに追加")}
        </Text>
      </TouchableOpacity>
      <DanimeSearchButton title={title} className="flex-1" />
    </View>
  );
}

function DanimeSearchButton({
  title,
  className = "",
}: {
  title: string;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      className={`${className} items-center rounded-lg bg-primary-soft py-2.5`}
      onPress={() => void Linking.openURL(buildDanimeWorkSearchUrl(title))}
      accessibilityRole="link"
      accessibilityLabel={t("{{title}}をdアニメストアで検索", {
        title,
      })}
      testID="work-detail-danime-search"
    >
      <Text className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
        {t("dアニメストアで検索")}
      </Text>
    </TouchableOpacity>
  );
}

function SaveFeedbackText({
  state,
  testID,
  className,
}: {
  state: SaveFeedbackState;
  testID: string;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <Text
      accessibilityLiveRegion="polite"
      testID={testID}
      {...(className !== undefined ? { className } : {})}
    >
      {t(
        state === "saving"
          ? "保存中…"
          : state === "saved"
            ? "保存しました"
            : "保存できませんでした",
      )}
    </Text>
  );
}

function StatusSectionFrame({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <View>
      <SectionTitle>{t("視聴ステータス")}</SectionTitle>
      {children}
    </View>
  );
}

function StatusSection({
  currentState,
  disabled,
  onSelect,
  feedback,
}: {
  currentState: WatchState | null;
  disabled: boolean;
  onSelect: (state: WatchState) => void;
  feedback: SaveFeedbackState | null;
}) {
  const { t } = useTranslation();
  return (
    <StatusSectionFrame>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-2">
          {WATCH_STATUSES.map((s) => (
            <TouchableOpacity
              key={s}
              onPress={() => onSelect(s)}
              disabled={disabled}
              className={`px-3 py-2 rounded-full border ${
                currentState === s
                  ? "border-indigo-500 bg-primary-soft dark:border-indigo-400"
                  : "border-slate-200 bg-surface dark:border-slate-600"
              }`}
              accessibilityRole="button"
              accessibilityState={{ selected: currentState === s }}
              {...selectionAccessibilityProps(currentState === s)}
              accessibilityLabel={t("視聴ステータスを{{state}}にする", {
                state: t(WATCH_STATUS_LABELS[s]),
              })}
              testID={`work-detail-status-${s}`}
            >
              <Text
                className={`text-xs font-medium ${
                  currentState === s ? "text-primary-text" : "text-muted"
                }`}
              >
                {t(WATCH_STATUS_LABELS[s])}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
      {feedback ? (
        <SaveFeedbackText
          state={feedback}
          testID="status-save-feedback"
          className="mt-2 text-xs text-muted"
        />
      ) : null}
    </StatusSectionFrame>
  );
}

function RatingSection({
  work,
  isWatched,
}: {
  work: WorkDetailSheetTarget;
  isWatched: boolean;
}) {
  const { t } = useTranslation();
  const ratingQuery = useWorkRating(work.annictWorkId);
  const upsert = useUpsertWorkRating(work.annictWorkId);
  const remove = useDeleteWorkRating(work.annictWorkId);
  const isMutating = upsert.isPending || remove.isPending;
  const [feedback, setFeedback] = useState<{
    workId: number;
    state: SaveFeedbackState;
  } | null>(null);
  const beginRatingSave = useLatestOperation();
  if (feedback != null && feedback.workId !== work.annictWorkId) {
    setFeedback(null);
  }

  const [optimistic, setOptimistic] = useState<{
    workId: number;
    rating: WorkRating | null;
  } | null>(null);
  const storedRating = ratingQuery.data?.rating ?? null;
  const visible = isWatched || storedRating != null;

  const [showHint, setShowHint] = useState(false);
  useEffect(() => {
    if (!visible) return;
    let mounted = true;
    void loadWorkRatingHintSeen().then((seen) => {
      if (seen) return;
      if (mounted) setShowHint(true);
      void markWorkRatingHintSeen();
    });
    return () => {
      mounted = false;
    };
  }, [visible]);
  const displayedRating =
    optimistic?.workId === work.annictWorkId
      ? optimistic.rating
      : (storedRating ?? ratingQuery.data?.annictRating ?? null);

  function selectRating(rating: WorkRating) {
    const next: WorkRating | null = rating === displayedRating ? null : rating;
    trackEvent(
      "work_rating_change",
      trackEventAttributes({
        from: displayedRating ?? "none",
        to: next ?? "none",
      }),
    );
    setOptimistic({ workId: work.annictWorkId, rating: next });
    if (next === null && storedRating == null) return;
    const workId = work.annictWorkId;
    const isLatest = beginRatingSave();
    setFeedback({ workId, state: "saving" });
    const request =
      next === null
        ? remove.mutateAsync()
        : upsert.mutateAsync({ rating: next });
    void request
      .then(() => {
        if (isLatest()) setFeedback({ workId, state: "saved" });
      })
      .catch((e: unknown) => {
        if (isLatest()) {
          setFeedback({ workId, state: "error" });
          setOptimistic(null);
        }
        const rolledBack = (e as WorkRatingError).rolledBack === true;
        alert(
          t("更新できませんでした"),
          rolledBack
            ? t("評価を更新できませんでした。元の状態に戻しました。")
            : t("一部の更新に失敗しました。"),
          { okLabel: t("OK") },
        );
      });
  }

  if (!visible) return null;

  return (
    <View>
      <SectionTitle>{t("この作品の評価")}</SectionTitle>
      {feedback?.workId === work.annictWorkId ? (
        <SaveFeedbackText
          state={feedback.state}
          testID="work-rating-save-feedback"
          className="mb-2 text-xs text-muted"
        />
      ) : null}
      {showHint ? (
        <Text className="text-xs text-muted mb-2">
          {t("評価するとおすすめの精度が上がります")}
        </Text>
      ) : null}
      {ratingQuery.isLoading ? (
        <SkeletonGroup className="flex-row gap-2" testID="work-rating-skeleton">
          {WORK_RATINGS.map((r) => (
            <Skeleton key={r} className="h-9 flex-1 rounded-full" />
          ))}
        </SkeletonGroup>
      ) : ratingQuery.isError ? (
        <View className="items-center py-2 gap-2">
          <Text className="text-xs text-muted">
            {t("評価を取得できませんでした")}
          </Text>
          <TouchableOpacity
            onPress={() => ratingQuery.refetch()}
            accessibilityRole="button"
            accessibilityLabel={t("評価を再取得")}
            testID="work-rating-retry"
          >
            <Text className="text-xs font-semibold text-primary-text">
              {t("再試行")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View className="flex-row gap-2">
          {WORK_RATINGS.map((r) => (
            <TouchableOpacity
              key={r}
              onPress={() => selectRating(r)}
              disabled={isMutating}
              className={`flex-1 items-center px-3 py-2 rounded-full border ${
                displayedRating === r
                  ? "border-indigo-500 bg-primary-soft dark:border-indigo-400"
                  : "border-slate-200 bg-surface dark:border-slate-600"
              }`}
              accessibilityRole="button"
              accessibilityState={{ selected: displayedRating === r }}
              {...selectionAccessibilityProps(displayedRating === r)}
              accessibilityLabel={t("この作品を{{rating}}と評価する", {
                rating: t(WORK_RATING_LABELS[r]),
              })}
              testID={`work-detail-rating-${r}`}
            >
              <Text
                className={`text-xs font-medium ${
                  displayedRating === r ? "text-primary-text" : "text-muted"
                }`}
              >
                {t(WORK_RATING_LABELS[r])}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

function useEpisodeRecording({
  workId,
  episodes,
  onTokenError,
  onEpisodesRecorded,
}: {
  workId: number;
  episodes: WorkEpisode[];
  onTokenError: (error: unknown) => boolean;
  onEpisodesRecorded: (annictWorkId: number, allWatched: boolean) => void;
}) {
  const { t } = useTranslation();
  const record = useRecordEpisode(workId);
  const unrecord = useUnrecordEpisode(workId);
  const [feedback, setFeedback] = useState<{
    workId: number;
    state: SaveFeedbackState;
  } | null>(null);
  const beginSave = useLatestOperation();
  if (feedback != null && feedback.workId !== workId) {
    setFeedback(null);
  }

  function notifyRecordError(isLatest: () => boolean, e: unknown) {
    if (isLatest()) {
      setFeedback({ workId, state: "error" });
    }
    if (onTokenError(e)) return;
    const rolledBack = (e as EpisodeRecordError).rolledBack === true;
    alert(
      t("更新できませんでした"),
      rolledBack
        ? t("話の記録を更新できませんでした。元の状態に戻しました。")
        : t("一部の更新に失敗しました。"),
      { okLabel: t("OK") },
    );
  }

  async function recordThrough(isLatest: () => boolean, episode: WorkEpisode) {
    const targets = episodes.filter(
      (e) => !e.watched && e.sortNumber <= episode.sortNumber,
    );
    const results = await Promise.allSettled(
      targets.map((e) => record.mutateAsync(e.annictEpisodeId)),
    );
    const recorded = new Set(
      targets
        .filter((_, i) => results[i]?.status === "fulfilled")
        .map((e) => e.annictEpisodeId),
    );
    if (recorded.size > 0) {
      onEpisodesRecorded(
        workId,
        episodes.every((e) => e.watched || recorded.has(e.annictEpisodeId)),
      );
    }
    const firstError = results.find(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    )?.reason;
    if (firstError) notifyRecordError(isLatest, firstError);
    else if (isLatest()) {
      setFeedback({ workId, state: "saved" });
    }
  }

  function toggleEpisode(episode: WorkEpisode) {
    const isLatest = beginSave();
    setFeedback({ workId, state: "saving" });
    trackEvent(
      "episode_record",
      trackEventAttributes({
        action: episode.watched ? "unrecord" : "record",
      }),
    );
    if (episode.watched) {
      void unrecord
        .mutateAsync(episode.annictEpisodeId)
        .then(() => {
          if (isLatest()) {
            setFeedback({ workId, state: "saved" });
          }
        })
        .catch((e: unknown) => notifyRecordError(isLatest, e));
      return;
    }
    void recordThrough(isLatest, episode);
  }

  return {
    feedback,
    isMutating: record.isPending || unrecord.isPending,
    toggleEpisode,
  };
}

function EpisodeSection({
  work,
  isWatched,
  onTokenError,
  onEpisodesRecorded,
}: {
  work: WorkDetailSheetTarget;
  isWatched: boolean;
  onTokenError: (error: unknown) => boolean;
  onEpisodesRecorded: (annictWorkId: number, allWatched: boolean) => void;
}) {
  const { t } = useTranslation();
  const episodesQuery = useWorkEpisodes(work.annictWorkId);
  const episodes = [...(episodesQuery.data?.episodes ?? [])].sort(
    (a, b) => a.sortNumber - b.sortNumber,
  );
  const { feedback, isMutating, toggleEpisode } = useEpisodeRecording({
    workId: work.annictWorkId,
    episodes,
    onTokenError,
    onEpisodesRecorded,
  });

  if (episodesQuery.isLoading) {
    return (
      <SkeletonGroup className="gap-2" testID="episode-list-skeleton">
        <Skeleton className="h-4 w-16 rounded" />
        <Skeleton className="mb-1 h-9 w-full rounded-lg" />
        <Skeleton className="h-6 w-3/4 rounded" />
        <Skeleton className="h-6 w-2/3 rounded" />
        <Skeleton className="h-6 w-5/6 rounded" />
      </SkeletonGroup>
    );
  }
  if (episodesQuery.isError) {
    return <EpisodeSectionError onRetry={() => episodesQuery.refetch()} />;
  }
  if (episodes.length === 0) return null;

  const nextEpisode = episodes.find((e) => !e.watched);

  return (
    <View>
      <SectionTitle>{t("話数")}</SectionTitle>
      {isWatched && nextEpisode != null ? (
        <Text className="mb-2 text-xs text-muted">
          {t("視聴ステータスと話数の記録は別です。未記録の話を記録できます。")}
        </Text>
      ) : null}
      {feedback?.workId === work.annictWorkId ? (
        <SaveFeedbackText
          state={feedback.state}
          testID="episode-save-feedback"
          className="mb-2 text-xs text-muted"
        />
      ) : null}
      <EpisodeNextRecordButton
        nextEpisode={nextEpisode}
        isMutating={isMutating}
        isWatched={isWatched}
        onRecord={toggleEpisode}
      />
      <View className="gap-1">
        {episodes.map((episode) => (
          <EpisodeCheckRow
            key={episode.annictEpisodeId}
            episode={episode}
            disabled={isMutating}
            onToggle={toggleEpisode}
          />
        ))}
      </View>
    </View>
  );
}

function EpisodeSectionError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View>
      <SectionTitle>{t("話数")}</SectionTitle>
      <View className="items-center py-2 gap-2">
        <Text className="text-xs text-muted">
          {t("話数情報を取得できませんでした")}
        </Text>
        <TouchableOpacity
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={t("話数情報を再取得")}
          testID="episode-list-retry"
        >
          <Text className="text-xs font-semibold text-primary-text">
            {t("再試行")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function EpisodeNextRecordButton({
  nextEpisode,
  isMutating,
  isWatched,
  onRecord,
}: {
  nextEpisode: WorkEpisode | undefined;
  isMutating: boolean;
  isWatched: boolean;
  onRecord: (episode: WorkEpisode) => void;
}) {
  const { t } = useTranslation();
  const active = nextEpisode != null && !isMutating;
  return (
    <TouchableOpacity
      className={`mb-3 items-center rounded-lg py-2.5 ${
        active ? "bg-primary" : "bg-surface-strong"
      }`}
      onPress={() => nextEpisode && onRecord(nextEpisode)}
      disabled={!active}
      accessibilityRole="button"
      accessibilityLabel={
        nextEpisode
          ? t("{{episode}}を視聴済みにする", {
              episode: episodeLabel(nextEpisode, t),
            })
          : t("全話記録済み")
      }
      testID="episode-record-next"
    >
      <Text
        className={`text-xs font-semibold ${
          active ? "text-white" : "text-secondary"
        }`}
      >
        {nextEpisode
          ? isWatched
            ? t("{{episode}}の視聴を記録", {
                episode: episodeLabel(nextEpisode, t),
              })
            : t("{{episode}}を記録", {
                episode: episodeLabel(nextEpisode, t),
              })
          : t("全話記録済み")}
      </Text>
    </TouchableOpacity>
  );
}

function EpisodeCheckRow({
  episode,
  disabled,
  onToggle,
}: {
  episode: WorkEpisode;
  disabled: boolean;
  onToggle: (episode: WorkEpisode) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      className="flex-row items-center gap-2.5 py-1.5"
      onPress={() => onToggle(episode)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: episode.watched, disabled }}
      accessibilityLabel={t("{{episode}}の視聴記録", {
        episode: episodeLabel(episode, t),
      })}
      testID={`episode-check-${episode.annictEpisodeId}`}
    >
      <Ionicons
        name={episode.watched ? "checkbox" : "square-outline"}
        size={18}
        color={episode.watched ? colors.primaryText : colors.textMuted}
      />
      <View className="flex-1 min-w-0 flex-row items-baseline gap-2">
        <Text
          className={`text-xs font-medium ${
            episode.watched ? "text-secondary" : "text-muted"
          }`}
        >
          {episodeLabel(episode, t)}
        </Text>
        {episode.title ? (
          <Text className="flex-1 text-xs text-muted" numberOfLines={1}>
            {episode.title}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

function ActionRow({
  title,
  isFavorite,
  isTogglingFavorite,
  onToggleFavorite,
  onOpenCharacterTierList,
}: {
  title: string;
  isFavorite: boolean;
  isTogglingFavorite: boolean;
  onToggleFavorite: () => void;
  onOpenCharacterTierList: () => void;
}) {
  const { t } = useTranslation();
  const palette = useAnimeListPalette();

  return (
    <View className="flex-row items-center gap-3">
      <TouchableOpacity
        className="flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-slate-200 bg-surface py-2.5 dark:border-slate-600"
        onPress={onToggleFavorite}
        disabled={isTogglingFavorite}
        accessibilityRole="button"
        accessibilityLabel={
          isFavorite
            ? t("{{title}}を推しから解除", { title })
            : t("{{title}}を推しに登録", { title })
        }
        testID="work-detail-favorite"
      >
        <Ionicons
          name={isFavorite ? "heart" : "heart-outline"}
          size={16}
          color={isFavorite ? palette.favoriteIconActive : palette.favoriteIcon}
        />
        <Text className="text-xs font-semibold text-secondary">
          {isFavorite ? t("推し登録を解除") : t("推しに登録")}
        </Text>
      </TouchableOpacity>
      {featureFlags.characterTierList ? (
        <TouchableOpacity
          className="flex-1 items-center rounded-lg bg-primary-soft py-2.5"
          onPress={onOpenCharacterTierList}
          accessibilityRole="button"
          accessibilityLabel={t("{{title}} のキャラクター Tier 表を作る", {
            title,
          })}
          testID="work-detail-character-tier-list"
        >
          <Text className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            {t("キャラ Tier 表を作る")}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
