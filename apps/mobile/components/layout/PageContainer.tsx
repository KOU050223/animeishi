import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Text } from "@mobile/components/ui";
import { useThemeColors } from "@mobile/lib/theme";
import {
  PC_CONTAINER_MAX_WIDTH,
  PC_MAIN_PADDING,
  TABLET_MAIN_PADDING,
  useResponsiveLayout,
} from "@mobile/lib/responsive";

export function PcPageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { isDesktop, showSidebar } = useResponsiveLayout();
  if (!showSidebar) {
    return <View className={className}>{children}</View>;
  }
  const paddingHorizontal = isDesktop ? PC_MAIN_PADDING : TABLET_MAIN_PADDING;
  return (
    <View
      style={{
        width: "100%",
        maxWidth: PC_CONTAINER_MAX_WIDTH,
        alignSelf: "center",
        paddingHorizontal,
      }}
      className={className}
    >
      {children}
    </View>
  );
}

export function PcPageHeader({
  title,
  breadcrumb,
  right,
}: {
  title: string;
  breadcrumb?: { label: string; onPress: () => void };
  right?: ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center justify-between gap-4">
      <View className="min-w-0 flex-1 gap-1">
        {breadcrumb ? (
          <View className="flex-row items-center gap-1">
            <Pressable
              onPress={breadcrumb.onPress}
              accessibilityRole="button"
              accessibilityLabel={breadcrumb.label}
              hitSlop={8}
              testID="pc-page-breadcrumb-parent"
            >
              <Text variant="subhead" tone="primary" className="font-medium">
                {breadcrumb.label}
              </Text>
            </Pressable>
            <Ionicons
              name="chevron-forward"
              size={14}
              color={colors.iconMuted}
            />
            <Text variant="subhead" tone="muted">
              {title}
            </Text>
          </View>
        ) : null}
        <Text variant="largeTitle" testID="pc-page-title">
          {title}
        </Text>
      </View>
      {right ? <View className="shrink-0">{right}</View> : null}
    </View>
  );
}
