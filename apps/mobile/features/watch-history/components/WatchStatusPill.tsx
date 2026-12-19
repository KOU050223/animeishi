import { StyleSheet, Text, TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@mobile/lib/theme";
import { Skeleton, SkeletonGroup } from "@mobile/components/ui/Skeleton";
import {
  WATCH_STATUS_PRESENTATION,
  watchStatusColor,
} from "@mobile/features/watch-history/watchStatusPresentation";
import {
  WATCH_STATUS_LABELS,
  type WatchState,
} from "@mobile/features/watch-history/watchStatusLabels";

const HIT_SLOP = { top: 10, bottom: 10, left: 10, right: 10 } as const;

/** サーバーの視聴ステータスを読めているか。読めるまでは未記録と区別して表示する。 */
export type WatchStatusPillPhase = "ready" | "loading" | "error";

export function WatchStatusPill({
  state,
  title,
  disabled = false,
  onImage = false,
  phase = "ready",
  onPress,
  onRetry,
  testID,
}: {
  state: WatchState | null;
  title: string;
  disabled?: boolean;
  onImage?: boolean;
  phase?: WatchStatusPillPhase;
  onPress: () => void;
  onRetry?: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();

  if (phase === "loading") {
    return (
      <SkeletonGroup
        accessibilityLabel={t("{{title}}の視聴ステータスを読み込んでいます", {
          title,
        })}
        {...(testID !== undefined ? { testID } : {})}
      >
        <Skeleton style={[styles.pill, styles.skeleton]} />
      </SkeletonGroup>
    );
  }

  if (phase === "error") {
    const mutedBackground = onImage
      ? colors.surfaceTranslucent
      : colors.surfaceMuted;
    return (
      <TouchableOpacity
        style={[styles.pill, { backgroundColor: mutedBackground }]}
        hitSlop={HIT_SLOP}
        disabled={disabled || !onRetry}
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t(
          "{{title}}の視聴ステータスを読み込めませんでした。タップで再読み込み",
          { title },
        )}
        testID={testID}
      >
        <Ionicons name="refresh" size={12} color={colors.textSecondary} />
        <Text style={[styles.label, { color: colors.textSecondary }]}>
          {t("再読み込み")}
        </Text>
      </TouchableOpacity>
    );
  }

  const label = state ? t(WATCH_STATUS_LABELS[state]) : t("未設定");
  const backgroundColor = state
    ? watchStatusColor(colors, state)
    : onImage
      ? colors.surfaceTranslucent
      : colors.surfaceMuted;
  const contentColor = state ? colors.onPrimary : colors.textSecondary;
  const icon = state ? WATCH_STATUS_PRESENTATION[state].icon : "add";

  return (
    <TouchableOpacity
      style={[styles.pill, { backgroundColor }]}
      hitSlop={HIT_SLOP}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t(
        "{{title}}の視聴ステータス：{{state}}。タップで変更",
        { title, state: label },
      )}
      testID={testID}
    >
      <Ionicons name={icon} size={12} color={contentColor} />
      <Text style={[styles.label, { color: contentColor }]}>{label}</Text>
      <Ionicons name="chevron-down" size={12} color={contentColor} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 24,
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 8,
  },
  // 「＋未設定⌄」のピルと同じ幅にして、読み込み後に配置がずれないようにする。
  skeleton: {
    width: 72,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
  },
});
