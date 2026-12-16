import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { recentlyEndedSeason } from "@animeishi/shared";
import { Text } from "@mobile/components/ui";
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
      className="flex-row items-center gap-3 rounded-card border border-border bg-surface px-3.5 py-3"
      onPress={() =>
        router.push({ pathname: "/season-best", params: { season } })
      }
      accessibilityRole="button"
      testID="season-best-home-card"
    >
      <View className="h-8 w-8 items-center justify-center">
        <Ionicons name="trophy-outline" size={20} color={colors.primary} />
      </View>
      <View className="flex-1">
        <Text variant="label">
          {data.saved
            ? t("{{season}}アニメのマイベストを見直す", {
                season: seasonLabel,
              })
            : t("{{season}}アニメのマイベストを選ぼう", {
                season: seasonLabel,
              })}
        </Text>
        <Text variant="caption" tone="secondary" className="mt-0.5">
          {t("観た作品から 3 本選んで共有できます")}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}
