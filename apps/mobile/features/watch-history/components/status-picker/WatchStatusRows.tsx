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
  return (
    <View>
      {WATCH_STATUS_ORDER.map((state) => {
        const active = currentState === state;
        const presentation = WATCH_STATUS_PRESENTATION[state];
        const statusColor = watchStatusColor(colors, state);
        return (
          <TouchableOpacity
            key={state}
            style={{
              minHeight: rowHeight,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              borderRadius: 8,
              paddingHorizontal: compact ? 8 : 10,
              backgroundColor: active ? colors.primarySoft : "transparent",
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
                size={compact ? 14 : 16}
                color={colors.onPrimary}
              />
            </View>
            <Text
              variant={compact ? "subhead" : "body"}
              tone="default"
              className="flex-1"
              numberOfLines={1}
            >
              {t(WATCH_STATUS_LABELS[state])}
            </Text>
            {active ? (
              <Ionicons
                name="checkmark"
                size={compact ? 16 : 18}
                color={colors.primaryText}
              />
            ) : null}
          </TouchableOpacity>
        );
      })}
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
          paddingHorizontal: compact ? 8 : 10,
        }}
        onPress={onClear}
        accessibilityRole="button"
        accessibilityLabel={t("ステータスを外す")}
        testID={testID ? `${testID}-clear` : undefined}
      >
        <View style={{ width: 28, alignItems: "center" }}>
          <Ionicons
            name="remove-circle-outline"
            size={compact ? 17 : 19}
            color={colors.danger}
          />
        </View>
        <Text
          variant={compact ? "subhead" : "body"}
          tone="danger"
          className="flex-1"
        >
          {t("ステータスを外す")}
        </Text>
      </TouchableOpacity>
      {showDetails ? (
        <TouchableOpacity
          style={{
            minHeight: rowHeight,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            borderRadius: 8,
            paddingHorizontal: compact ? 8 : 10,
          }}
          onPress={onOpenDetails}
          accessibilityRole="button"
          accessibilityLabel={t("作品の詳細を開く")}
          testID={testID ? `${testID}-open-details` : undefined}
        >
          <View style={{ width: 28, alignItems: "center" }}>
            <Ionicons
              name="information-circle-outline"
              size={compact ? 17 : 19}
              color={colors.textSecondary}
            />
          </View>
          <Text
            variant={compact ? "subhead" : "body"}
            tone="secondary"
            className="flex-1"
          >
            {t("作品の詳細を開く")}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
