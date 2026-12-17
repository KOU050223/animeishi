import type { ReactNode } from "react";
import { View } from "react-native";
import { useAuth } from "@clerk/expo";
import { useSegments } from "expo-router";
import { useResponsiveLayout } from "@mobile/lib/responsive";
import {
  resolveActiveSidebarNav,
  shouldShowSidebarForSegments,
} from "../sidebarRoutes";
import { PcSidebar } from "./PcSidebar";

export function WebAppShell({ children }: { children: ReactNode }) {
  const { isSignedIn } = useAuth();
  const segments = useSegments();
  const { showSidebar } = useResponsiveLayout();

  const renderSidebar =
    showSidebar && !!isSignedIn && shouldShowSidebarForSegments(segments);

  if (!renderSidebar) {
    return <>{children}</>;
  }

  return (
    <View className="flex-1 flex-row bg-background" testID="web-app-shell">
      <PcSidebar activeKey={resolveActiveSidebarNav(segments)} />
      <View className="min-w-0 flex-1">{children}</View>
    </View>
  );
}
