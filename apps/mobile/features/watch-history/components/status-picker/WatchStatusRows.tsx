import { TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Text } from "@mobile/components/ui/Text";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import { useThemeColors } from "@mobile/lib/theme";
import {
  WATCH_STATUS_ORDER,
  WATCH_STATUS_PRESENTATION,
  watchStatusColor,
} from "@mobile/features/watch-history/watchStatusPresentation";
import {
  WATCH_STATUS_LABELS,
  type WatchState,
} from "@mobile/features/watch-history/watchStatusLabels";

export function WatchStatusRows({
  currentState,
  rowHeight,
  compact,
  showDetails,
  testID,
  onSelect,
  onClear,
  onOpenDetails,
}: {
  currentState: WatchState | null;
  rowHeight: number;
  compact: boolean;
  showDetails: boolean;
  testID?: string | undefined;
  onSelect: (state: WatchState) => void;
  onClear: () => void;
  onOpenDetails: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const optionRows = WATCH_STATUS_ORDER.map((state, index) => {
    const active = currentState === state;
    const presentation = WATCH_STATUS_PRESENTATION[state];
    const statusColor = watchStatusColor(colors, state);
    const isLast = index === WATCH_STATUS_ORDER.length - 1;
    return (
      <TouchableOpacity
        key={state}
        style={{
          minHeight: rowHeight,
          flexDirection: "row",
          alignItems: "center",
          gap: compact ? 10 : 12,
          borderRadius: compact ? 8 : 0,
          paddingHorizontal: compact ? 8 : 16,
          backgroundColor: active
            ? colors.primarySoft
            : compact
              ? "transparent"
              : colors.surface,
          borderBottomWidth: !compact && !isLast ? 1 : 0,
          borderBottomColor: colors.borderMuted,
        }}
        onPress={() => onSelect(state)}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        {...selectionAccessibilityProps(active)}
        accessibilityLabel={t("{{state}}に変更", {
          state: t(WATCH_STATUS_LABELS[state]),
        })}
        testID={testID ? `${testID}-option-${state}` : undefined}
      >
        <View
          style={{
            width: 28,
            height: 28,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 14,
            backgroundColor: statusColor,
          }}
        >
          <Ionicons
            name={presentation.icon}
            size={14}
            color={colors.onPrimary}
          />
        </View>
        <Text
          variant={compact ? "subhead" : "body"}
          tone="default"
          className={`flex-1 ${active ? "font-bold" : "font-medium"}`}
          numberOfLines={1}
        >
          {t(WATCH_STATUS_LABELS[state])}
        </Text>
        {active ? (
          <Ionicons
            name="checkmark"
            size={compact ? 16 : 20}
            color={colors.primary}
          />
        ) : null}
      </TouchableOpacity>
    );
  });

  if (compact) {
    return (
      <View>
        {optionRows}
        <View
          style={{
            height: 1,
            marginVertical: 6,
            backgroundColor: colors.borderMuted,
          }}
        />
        <TouchableOpacity
          style={{
            minHeight: rowHeight,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            borderRadius: 8,
            paddingHorizontal: 8,
          }}
          onPress={onClear}
          accessibilityRole="button"
          accessibilityLabel={t("ステータスを外す")}
          testID={testID ? `${testID}-clear` : undefined}
        >
          <View style={{ width: 28, alignItems: "center" }}>
            <Ionicons
              name="remove-circle-outline"
              size={17}
              color={colors.danger}
            />
          </View>
          <Text variant="subhead" tone="danger" className="flex-1">
            {t("ステータスを外す")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View>
      <View className="overflow-hidden rounded-card bg-surface">
        {optionRows}
      </View>
      <View className="mt-3 flex-row items-center justify-between px-1 py-2">
        <TouchableOpacity
          hitSlop={8}
          onPress={onClear}
          accessibilityRole="button"
          accessibilityLabel={t("ステータスを外す")}
          testID={testID ? `${testID}-clear` : undefined}
        >
          <Text variant="label" tone="danger" className="font-normal">
            {t("ステータスを外す")}
          </Text>
        </TouchableOpacity>
        {showDetails ? (
          <TouchableOpacity
            hitSlop={8}
            onPress={onOpenDetails}
            accessibilityRole="button"
            accessibilityLabel={t("作品の詳細を開く")}
            testID={testID ? `${testID}-open-details` : undefined}
          >
            <Text variant="label" tone="primary">
              {t("作品の詳細を開く")}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}
