import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { recentlyEndedSeason } from "@animeishi/shared";
import { useSeasonBest } from "@mobile/features/season-best/useSeasonBest";
import { seasonBestLabel } from "@mobile/features/season-best/seasonLabel";
import { useThemeColors } from "@mobile/lib/theme";

/** クールが終わってから 2 週間だけ、そのクールのマイベストを作る導線を出す。 */
export function SeasonBestHomeCard({ now }: { now?: Date } = {}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const season = recentlyEndedSeason(now);
  const { data } = useSeasonBest(season);

  if (season === null || !data || data.works.length === 0) return null;

  const seasonLabel = seasonBestLabel(season, t);
  return (
    <Pressable
      className="mt-6 flex-row items-center rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950"
      onPress={() =>
        router.push({ pathname: "/season-best", params: { season } })
      }
      accessibilityRole="button"
      testID="season-best-home-card"
    >
      <Ionicons name="trophy-outline" size={24} color={colors.primaryText} />
      <View className="ml-3 flex-1">
        <Text className="text-sm font-semibold text-foreground">
          {data.saved
            ? t("{{season}}アニメのマイベストを見直す", {
                season: seasonLabel,
              })
            : t("{{season}}アニメのマイベストを選ぼう", {
                season: seasonLabel,
              })}
        </Text>
        <Text className="mt-0.5 text-xs text-secondary">
          {t("観た作品から 3 本選んで共有できます")}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </Pressable>
  );
}
