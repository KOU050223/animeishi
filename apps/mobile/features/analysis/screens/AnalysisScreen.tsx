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
import {
  useAnalysis,
  useGenerateAnalysis,
  type AnalysisResult,
} from "@mobile/features/analysis/useAnalysis";
import {
  useGenerateRecommendations,
  useRecommendations,
  type RecommendedWork,
} from "@mobile/features/analysis/useRecommendations";
import {
  useUpsertWatchHistory,
  useWatchHistory,
} from "@mobile/features/watch-history/useWatchHistory";
import { WATCH_STATUS_LABELS } from "@mobile/features/watch-history/watchStatusLabels";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@mobile/features/favorites/useFavorites";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useAnnictTokenErrorPrompt } from "@mobile/features/annict";
import { trackEvent } from "@mobile/lib/events";
import { trackEventAttributes } from "@animeishi/observability";
import { useThemeColors } from "@mobile/lib/theme";
import { BackButton } from "@mobile/components/ui";
import {
  AnimeWorkDetailSheet,
  type WorkDetailSheetTarget,
} from "@mobile/features/works/components";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { formatWorkSeason } from "@mobile/components/anime-list/animeListUtils";
import { alert } from "@mobile/lib/dialog";

// generatedAt（ISO 8601）の表示用。Hermes の Intl 実装差を避けるため
// toLocaleString ではなく手動で整形する。
function formatGeneratedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AnalysisScreen() {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useAnalysis();
  const { data: currentWatchHistory } = useWatchHistory();
  const generate = useGenerateAnalysis();

  const analysis = data?.analysis ?? null;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/");
  };

  const screenOptions = (
    <Stack.Screen
      options={{
        title: t("AI 視聴傾向分析"),
        headerBackVisible: false,
        headerLeft: () => (
          <BackButton
            onPress={handleBack}
            accessibilityLabel={t("戻る")}
            testID="analysis-back-button"
          />
        ),
      }}
    />
  );

  const onGenerate = (runType: "initial" | "regenerate") => {
    trackEvent("analysis_generate", trackEventAttributes({ runType }));
    generate.mutate();
  };

  const generateErrorMessage =
    generate.error instanceof ApiRequestError
      ? t(generate.error.message, { defaultValue: generate.error.message })
      : generate.isError
        ? t("分析に失敗しました。時間をおいて再度お試しください")
        : null;

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-white dark:bg-slate-900">
        <ActivityIndicator size="large" color={colors.primaryText} />
      </View>
    );
  }

  if (isError) {
    return (
      <SafeAreaView
        className="flex-1 bg-white dark:bg-slate-900"
        edges={["bottom"]}
      >
        {screenOptions}
        <View className="flex-1 items-center justify-center px-8">
          <Text className="mb-4 text-center text-danger">
            {t("分析結果の取得に失敗しました")}
          </Text>
          <TouchableOpacity
            className="rounded-lg bg-indigo-600 px-6 py-3"
            onPress={() => refetch()}
            accessibilityRole="button"
            accessibilityLabel={t("分析結果を再取得")}
          >
            <Text className="font-semibold text-white">
              {t("もう一度試す")}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["bottom"]}
    >
      {screenOptions}
      <ScrollView contentContainerClassName="px-4 pb-12">
        <View className="pb-3">
          <Text className="mt-1 text-xs text-muted">
            {t(
              "あなたの視聴履歴をもとに、AI が視聴傾向とおすすめジャンルを分析します",
            )}
          </Text>
          <Text className="mt-1 text-xs text-muted">
            {t(
              "「分析する」「再分析する」「おすすめを出す」を押したときだけ、視聴履歴（作品タイトル・視聴ステータス・作品評価）と選択したジャンルを Cloudflare Workers AI で処理します。AI の学習には使われません",
            )}
          </Text>
        </View>

        {analysis === null ? (
          <View className="items-center justify-center py-16">
            <Text className="mb-6 text-center text-muted">
              {t("まだ分析結果がありません")}
            </Text>
            <GenerateButton
              label={t("分析する")}
              pendingLabel={t("分析中...")}
              isPending={generate.isPending}
              onPress={() => onGenerate("initial")}
              colors={colors}
            />
          </View>
        ) : (
          <View>
            <View className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
              <Text className="mb-2 text-sm font-semibold text-secondary">
                {t("視聴傾向")}
              </Text>
              {analysis.epithet ? (
                <Text className="mb-2 text-lg font-bold text-foreground">
                  {analysis.epithet}
                </Text>
              ) : null}
              <Text className="text-base leading-6 text-foreground">
                {analysis.summary}
              </Text>

              {analysis.recommendedGenres.length > 0 ? (
                <View className="mt-4">
                  <Text className="mb-2 text-sm font-semibold text-secondary">
                    {t("おすすめジャンル")}
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {analysis.recommendedGenres.map((genre) => (
                      <View
                        key={genre}
                        className="bg-purple-100 dark:bg-purple-900 rounded-full px-3 py-1"
                      >
                        <Text className="text-purple-700 dark:text-purple-300 text-sm">
                          {genre}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>

            {analysis.sections.map((section) => (
              <AnalysisSectionCard key={section.key} section={section} />
            ))}

            <Text className="mt-3 text-xs text-muted">
              {t("集計時点の視聴履歴: {{count}} 件", {
                count: analysis.workCount,
              })}
            </Text>
            <Text className="text-xs text-muted">
              {t("集計日時: {{date}}", {
                date: formatGeneratedAt(analysis.generatedAt),
              })}
            </Text>
            {currentWatchHistory &&
            currentWatchHistory.length !== analysis.workCount ? (
              <Text className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                {t(
                  "現在の視聴履歴: {{count}} 件。再分析すると現在の履歴で更新されます",
                  { count: currentWatchHistory.length },
                )}
              </Text>
            ) : null}

            <View className="mt-4">
              <GenerateButton
                label={t("再分析する")}
                pendingLabel={t("分析中...")}
                isPending={generate.isPending}
                onPress={() => onGenerate("regenerate")}
                colors={colors}
              />
              <Text className="mt-2 text-xs text-muted">
                {t(
                  "視聴履歴が変わると次回の実行で結果が更新されます（1 日あたりの実行回数に上限があります）",
                )}
              </Text>
            </View>

            <RecommendationsSection />
          </View>
        )}

        {generateErrorMessage ? (
          <View className="mt-4 rounded-lg bg-red-50 dark:bg-red-950 px-4 py-3">
            <Text className="text-sm text-danger" accessibilityRole="alert">
              {generateErrorMessage}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function AnalysisSectionCard({
  section,
}: {
  section: AnalysisResult["sections"][number];
}) {
  const { t } = useTranslation();
  const scope =
    section.key === "genres"
      ? t("視聴予定を除き、ジャンル情報のある作品を集計")
      : section.key === "seasons"
        ? t("視聴予定を除き、放送年が分かる作品を集計")
        : section.key === "popularity"
          ? t("視聴予定を除き、視聴者数の情報がある作品を集計")
          : null;
  return (
    <View className="mt-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
      <Text className="mb-1 text-sm font-semibold text-secondary">
        {section.title}
      </Text>
      {scope ? <Text className="mb-2 text-xs text-muted">{scope}</Text> : null}
      <Text className="text-sm leading-6 text-foreground">
        {section.insight}
      </Text>
      <View className="mt-3 gap-1">
        {section.facts.map((fact) => (
          <View
            key={fact.label}
            className="flex-row items-baseline justify-between"
          >
            <Text className="text-xs text-muted">{fact.label}</Text>
            <Text className="ml-2 flex-1 text-right text-xs font-medium text-secondary">
              {fact.value}
            </Text>
          </View>
        ))}
      </View>
      {section.evidenceWorks.length > 0 ? (
        <View className="mt-3 border-t border-slate-100 pt-2 dark:border-slate-700">
          <Text className="mb-1 text-xs text-muted">
            {t("根拠となった作品")}
          </Text>
          {section.evidenceWorks.map((work) => (
            <Text
              key={work.annictWorkId}
              className="text-xs leading-5 text-secondary"
            >
              {`・${work.title}（${WATCH_STATUS_LABELS[work.state] ?? work.state}）`}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function RecommendationsSection() {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const router = useRouter();
  const {
    data,
    isLoading: isLoadingRecommendations,
    isError: isRecommendationsError,
    refetch: refetchRecommendations,
  } = useRecommendations();
  const generate = useGenerateRecommendations();
  const upsertHistory = useUpsertWatchHistory();
  const { data: watchHistory } = useWatchHistory();
  const promptAnnictTokenError = useAnnictTokenErrorPrompt("analysis");
  const [selectedWork, setSelectedWork] = useState<RecommendedWork | null>(
    null,
  );
  const favoriteIds = useFavoriteIds();
  const { toggle: toggleFavorite, isPending: isTogglingFavorite } =
    useToggleFavorite(favoriteIds, {
      onError: (e) =>
        alert(
          t("推しを更新できませんでした"),
          e instanceof ApiRequestError
            ? t(e.message, { defaultValue: e.message })
            : t("推しの更新に失敗しました"),
          { okLabel: "OK" },
        ),
    });
  const [registeredIds, setRegisteredIds] = useState<Set<number>>(
    () => new Set(),
  );

  const recommendations = data?.recommendations ?? null;

  const historyIds = new Set((watchHistory ?? []).map((h) => h.annictWorkId));
  const isRegistered = (annictWorkId: number) =>
    registeredIds.has(annictWorkId) || historyIds.has(annictWorkId);

  const onGenerate = (runType: "initial" | "regenerate") => {
    trackEvent(
      "recommendation_generate",
      trackEventAttributes({
        runType,
      }),
    );
    generate.mutate();
  };

  const onWannaWatch = (work: RecommendedWork) => {
    upsertHistory.mutate(
      { annictWorkId: work.annictWorkId, data: { state: "WANNA_WATCH" } },
      {
        onSuccess: () => {
          setRegisteredIds((prev) => new Set(prev).add(work.annictWorkId));
        },
        onError: (error) => {
          if (promptAnnictTokenError(error)) return;
          alert(
            t("「見たい」の登録に失敗しました"),
            error instanceof ApiRequestError
              ? t(error.message, { defaultValue: error.message })
              : t("視聴履歴の更新に失敗しました"),
            { okLabel: "OK" },
          );
        },
      },
    );
  };

  const openCharacterTierList = (work: WorkDetailSheetTarget) => {
    trackEvent("character_tier_open");
    router.push({
      pathname: "/tier-list",
      params: {
        kind: "character",
        workId: String(work.annictWorkId),
        workTitle: work.title,
      },
    });
  };

  const errorMessage =
    generate.error instanceof ApiRequestError
      ? t(generate.error.message, { defaultValue: generate.error.message })
      : generate.isError
        ? t("おすすめの生成に失敗しました。時間をおいて再度お試しください")
        : null;

  if (isRecommendationsError && data === undefined) {
    return (
      <View className="mt-6">
        <Text className="mb-2 text-sm font-semibold text-secondary">
          {t("おすすめ作品")}
        </Text>
        <View className="items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <Text className="mb-3 text-center text-sm text-danger">
            {t("おすすめの取得に失敗しました")}
          </Text>
          <TouchableOpacity
            className="rounded-lg bg-indigo-600 px-4 py-2"
            onPress={() => refetchRecommendations()}
            accessibilityRole="button"
            accessibilityLabel={t("おすすめを再取得")}
            testID="recommendations-retry-button"
          >
            <Text className="text-sm font-semibold text-white">
              {t("もう一度試す")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View className="mt-6">
      <Text className="mb-2 text-sm font-semibold text-secondary">
        {t("おすすめ作品")}
      </Text>

      {isLoadingRecommendations ? (
        <ActivityIndicator
          className="my-4 self-start"
          color={colors.primaryText}
        />
      ) : null}

      {recommendations && recommendations.works.length > 0 ? (
        <View className="gap-3">
          {recommendations.works.map((work) => (
            <RecommendationCard
              key={work.annictWorkId}
              work={work}
              registered={isRegistered(work.annictWorkId)}
              registerPending={upsertHistory.isPending}
              onWannaWatch={() => onWannaWatch(work)}
              onOpenDetail={() => setSelectedWork(work)}
            />
          ))}
        </View>
      ) : null}
      {recommendations && recommendations.works.length === 0 ? (
        <Text className="mb-3 text-sm text-muted">
          {t("条件に合うおすすめが見つかりませんでした")}
        </Text>
      ) : null}

      <View {...(recommendations ? { className: "mt-4" } : {})}>
        <GenerateButton
          label={t("おすすめを出す")}
          pendingLabel={t("おすすめを生成中...")}
          isPending={generate.isPending}
          onPress={() => onGenerate(recommendations ? "regenerate" : "initial")}
          colors={colors}
        />
        <Text className="mt-2 text-xs text-muted">
          {t(
            "視聴履歴に無い作品から今期・過去作を提案します（1 日あたりの実行回数に上限があります）",
          )}
        </Text>
      </View>

      {errorMessage ? (
        <View className="mt-4 rounded-lg bg-red-50 dark:bg-red-950 px-4 py-3">
          <Text className="text-sm text-danger" accessibilityRole="alert">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <AnimeWorkDetailSheet
        work={selectedWork}
        onClose={() => setSelectedWork(null)}
        isFavorite={
          selectedWork != null && favoriteIds.has(selectedWork.annictWorkId)
        }
        isTogglingFavorite={isTogglingFavorite}
        onToggleFavorite={() => {
          if (selectedWork) toggleFavorite(selectedWork.annictWorkId);
        }}
        onOpenCharacterTierList={openCharacterTierList}
      />
    </View>
  );
}

function RecommendationCard({
  work,
  registered,
  registerPending,
  onWannaWatch,
  onOpenDetail,
}: {
  work: RecommendedWork;
  registered: boolean;
  registerPending: boolean;
  onWannaWatch: () => void;
  onOpenDetail: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      className="flex-row rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3"
      testID={`recommendation-item-${work.annictWorkId}`}
    >
      <WorkThumbnail uri={work.hostedImageUrl} title={work.title} />
      <View className="ml-3 flex-1">
        <Text
          className="text-sm font-semibold text-foreground"
          numberOfLines={2}
        >
          {work.title}
        </Text>
        {work.seasonYear ? (
          <Text className="mt-0.5 text-xs text-muted">
            {formatWorkSeason(work, t)}
          </Text>
        ) : null}
        {work.reason ? (
          <Text className="mt-1 text-xs text-muted" numberOfLines={2}>
            {work.reason}
          </Text>
        ) : null}
        <View className="mt-2 flex-row gap-2">
          <TouchableOpacity
            className={
              registered
                ? "rounded-lg bg-slate-300 dark:bg-slate-600 px-3 py-1.5"
                : "rounded-lg bg-indigo-600 px-3 py-1.5"
            }
            onPress={onWannaWatch}
            disabled={registered || registerPending}
            accessibilityRole="button"
            accessibilityLabel={t("{{title}} を見たいに登録", {
              title: work.title,
            })}
            testID={`recommendation-wanna-watch-${work.annictWorkId}`}
          >
            <Text
              className={
                registered
                  ? "text-xs font-semibold text-foreground"
                  : "text-xs font-semibold text-white"
              }
            >
              {registered ? t("登録済み") : t("見たい")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-1.5"
            onPress={onOpenDetail}
            accessibilityRole="button"
            accessibilityLabel={t("{{title}} の詳細を開く", {
              title: work.title,
            })}
            testID={`recommendation-detail-${work.annictWorkId}`}
          >
            <Text className="text-xs font-semibold text-secondary">
              {t("詳細")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function GenerateButton({
  label,
  pendingLabel,
  isPending,
  onPress,
  colors,
}: {
  label: string;
  pendingLabel: string;
  isPending: boolean;
  onPress: () => void;
  colors: ReturnType<typeof useThemeColors>;
}) {
  return (
    <TouchableOpacity
      className="items-center rounded-lg bg-indigo-600 px-6 py-3"
      onPress={onPress}
      disabled={isPending}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {isPending ? (
        <View className="flex-row items-center gap-2">
          <ActivityIndicator color={colors.onPrimary} />
          <Text className="font-semibold text-white">{pendingLabel}</Text>
        </View>
      ) : (
        <Text className="font-semibold text-white">{label}</Text>
      )}
    </TouchableOpacity>
  );
}
