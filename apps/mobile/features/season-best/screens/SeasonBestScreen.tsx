import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  SEASON_BEST_HASHTAG,
  SEASON_BEST_MAX_WORKS,
  parseSeason,
} from "@animeishi/shared";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { alert } from "@mobile/lib/dialog";
import { useThemeColors } from "@mobile/lib/theme";
import { webUrl } from "@mobile/lib/webUrl";
import { WATCH_STATUS_LABELS } from "@mobile/features/watch-history/watchStatusLabels";
import { WORK_RATING_LABELS } from "@mobile/features/work-ratings/useWorkRating";
import { seasonBestLabel } from "@mobile/features/season-best/seasonLabel";
import {
  buildSeasonBestShareUrl,
  initialSeasonBestSelection,
  toggleSeasonBestSelection,
} from "@mobile/features/season-best/selection";
import { shareSeasonBest } from "@mobile/features/season-best/share";
import {
  useSaveSeasonBest,
  useSeasonBest,
} from "@mobile/features/season-best/useSeasonBest";
import type {
  SeasonBestResponse,
  SeasonBestWork,
} from "@mobile/lib/queries/seasonBests";

export function SeasonBestScreen({ season }: { season: string | undefined }) {
  const { t } = useTranslation();
  const validSeason = season && parseSeason(season) ? season : null;
  // ホームのカードが読んだ後に視聴状態が変わっていることがあるので、開くたびに取り直す
  const { data, isLoading, isError, refetch } = useSeasonBest(validSeason, {
    refetchOnMount: "always",
  });

  return (
    <SafeAreaView
      className="flex-1 bg-slate-50 dark:bg-slate-950"
      edges={["bottom"]}
      testID="season-best-screen"
    >
      <Stack.Screen options={{ title: t("今期のマイベスト") }} />
      {validSeason === null ? (
        <Message text={t("クールの指定が正しくありません")} />
      ) : isLoading ? (
        <ActivityIndicator className="mt-10" />
      ) : isError || !data ? (
        <Message
          text={t("読み込みに失敗しました")}
          actionLabel={t("再試行")}
          onAction={() => void refetch()}
        />
      ) : (
        <SeasonBestEditor
          key={`${validSeason}:${data.saved?.shareToken ?? ""}`}
          season={validSeason}
          data={data}
        />
      )}
    </SafeAreaView>
  );
}

function SeasonBestEditor({
  season,
  data,
}: {
  season: string;
  data: SeasonBestResponse;
}) {
  const { t } = useTranslation();
  const save = useSaveSeasonBest();
  const [rawSelection, setSelection] = useState(() =>
    initialSeasonBestSelection(data),
  );
  const selection = rawSelection.filter((id) =>
    data.works.some((work) => work.annictWorkId === id),
  );
  const seasonLabel = seasonBestLabel(season, t);
  const savedIds = data.saved?.annictWorkIds ?? null;
  const isSavedSelection =
    savedIds !== null &&
    savedIds.length === selection.length &&
    savedIds.every((id, i) => selection[i] === id);

  const handleSave = () => {
    if (selection.length === 0 || save.isPending) return;
    save.mutate(
      { season, annictWorkIds: selection },
      {
        onError: () =>
          alert(
            t("保存に失敗しました"),
            t("時間をおいて再度お試しください。"),
            {
              okLabel: "OK",
            },
          ),
      },
    );
  };

  if (data.works.length === 0) {
    return (
      <Message
        text={t("{{season}}アニメに「視聴済み」「視聴中」の作品がありません", {
          season: seasonLabel,
        })}
      />
    );
  }

  return (
    <FlatList
      data={data.works}
      keyExtractor={(work) => String(work.annictWorkId)}
      contentContainerClassName="p-4 pb-10"
      ListHeaderComponent={
        <Text className="mb-3 text-sm text-secondary">
          {t(
            "{{season}}アニメから、よかった作品を {{max}} 本まで選んでください。選んだ順が順位になります。",
            { season: seasonLabel, max: SEASON_BEST_MAX_WORKS },
          )}
        </Text>
      }
      renderItem={({ item }) => (
        <SeasonBestWorkRow
          work={item}
          rank={selection.indexOf(item.annictWorkId) + 1}
          disabled={
            selection.length >= SEASON_BEST_MAX_WORKS &&
            !selection.includes(item.annictWorkId)
          }
          onPress={() =>
            setSelection(
              toggleSeasonBestSelection(selection, item.annictWorkId),
            )
          }
        />
      )}
      ItemSeparatorComponent={() => <View className="h-2" />}
      ListFooterComponent={
        <View className="mt-4">
          {isSavedSelection && data.saved ? (
            <SeasonBestSharePanel
              seasonLabel={seasonLabel}
              shareToken={data.saved.shareToken}
            />
          ) : (
            <TouchableOpacity
              className={`items-center rounded-xl bg-primary px-4 py-3 ${
                selection.length === 0 || save.isPending ? "opacity-50" : ""
              }`}
              disabled={selection.length === 0 || save.isPending}
              onPress={handleSave}
              accessibilityRole="button"
              testID="season-best-save"
            >
              <Text className="text-sm font-semibold text-on-primary">
                {save.isPending
                  ? t("保存中...")
                  : t("このベストで共有リンクを作る")}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      }
    />
  );
}

function SeasonBestWorkRow({
  work,
  rank,
  disabled,
  onPress,
}: {
  work: SeasonBestWork;
  rank: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const selected = rank > 0;
  const meta = [
    t(WATCH_STATUS_LABELS[work.state]),
    work.rating ? t(WORK_RATING_LABELS[work.rating]) : null,
  ]
    .filter(Boolean)
    .join(" ・ ");
  return (
    <Pressable
      className={`flex-row items-center rounded-xl border p-2 ${
        selected
          ? "border-primary bg-indigo-50 dark:bg-indigo-950"
          : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
      } ${disabled ? "opacity-50" : ""}`}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={work.title}
      testID={`season-best-work-${work.annictWorkId}`}
    >
      <WorkThumbnail
        uri={work.hostedImageUrl}
        title={work.title}
        width={48}
        height={64}
        radius={6}
      />
      <View className="ml-3 flex-1">
        <Text
          className="text-sm font-semibold text-foreground"
          numberOfLines={2}
        >
          {work.title}
        </Text>
        <Text className="mt-0.5 text-xs text-muted">{meta}</Text>
      </View>
      {selected ? (
        <View className="h-8 w-8 items-center justify-center rounded-full bg-primary">
          <Text className="text-sm font-bold text-on-primary">{rank}</Text>
        </View>
      ) : (
        <Ionicons name="ellipse-outline" size={28} color={colors.textMuted} />
      )}
    </Pressable>
  );
}

function SeasonBestSharePanel({
  seasonLabel,
  shareToken,
}: {
  seasonLabel: string;
  shareToken: string;
}) {
  const { t } = useTranslation();
  const url = buildSeasonBestShareUrl(shareToken, webUrl);
  const text = t("{{season}}アニメのマイベストを選びました {{hashtag}}", {
    season: seasonLabel,
    hashtag: SEASON_BEST_HASHTAG,
  });
  const [copied, setCopied] = useState(false);

  const handleShare = () => {
    void shareSeasonBest({ text, url }).catch(() =>
      alert(t("共有に失敗しました"), t("時間をおいて再度お試しください。"), {
        okLabel: "OK",
      }),
    );
  };

  const handleCopy = () => {
    void Clipboard.setStringAsync(`${text}\n${url}`)
      .then(() => setCopied(true))
      .catch(() =>
        alert(
          t("コピーできませんでした"),
          t("URL を長押しして選択してください。"),
          { okLabel: "OK" },
        ),
      );
  };

  return (
    <View className="gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <Text className="text-sm font-semibold text-foreground">
        {t("共有リンクを作りました")}
      </Text>
      <Text selectable className="text-xs text-secondary">
        {url}
      </Text>
      <TouchableOpacity
        className="items-center rounded-xl bg-primary px-4 py-3"
        onPress={handleShare}
        accessibilityRole="button"
        testID="season-best-share"
      >
        <Text className="text-sm font-semibold text-on-primary">
          {t("共有する")}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        className="items-center rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700"
        onPress={handleCopy}
        accessibilityRole="button"
        testID="season-best-copy"
      >
        <Text className="text-sm font-semibold text-foreground">
          {copied ? t("コピーしました") : t("共有文と URL をコピー")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function Message({
  text,
  actionLabel,
  onAction,
}: {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View className="items-center px-6 pt-16">
      <Text className="text-center text-sm text-secondary">{text}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity
          className="mt-4 rounded-lg border border-slate-200 px-4 py-2 dark:border-slate-700"
          onPress={onAction}
          accessibilityRole="button"
        >
          <Text className="text-sm font-semibold text-foreground">
            {actionLabel}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
