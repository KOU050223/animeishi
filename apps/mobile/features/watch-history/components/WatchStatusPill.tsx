import { StyleSheet, Text, TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@mobile/lib/theme";
import {
  WATCH_STATUS_PRESENTATION,
  watchStatusColor,
} from "@mobile/features/watch-history/watchStatusPresentation";
import {
  WATCH_STATUS_LABELS,
  type WatchState,
} from "@mobile/features/watch-history/watchStatusLabels";

const HIT_SLOP = { top: 10, bottom: 10, left: 10, right: 10 } as const;

export function WatchStatusPill({
  state,
  title,
  disabled = false,
  onPress,
  testID,
}: {
  state: WatchState | null;
  title: string;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const label = state ? t(WATCH_STATUS_LABELS[state]) : t("未設定");
  const backgroundColor = state
    ? watchStatusColor(colors, state)
    : colors.surfaceTranslucent;
  const contentColor = state ? colors.onPrimary : colors.textSecondary;
  const icon = state ? WATCH_STATUS_PRESENTATION[state].icon : "add";

  return (
    <TouchableOpacity
      style={[
        styles.pill,
        { backgroundColor },
        !state && { borderColor: colors.borderStrong, borderWidth: 1 },
      ]}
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
      <Text style={[styles.label, { color: contentColor }]} numberOfLines={1}>
        {label}
      </Text>
      <Ionicons name="chevron-down" size={12} color={contentColor} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 8,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
  },
});
