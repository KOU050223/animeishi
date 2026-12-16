import type { ComponentProps } from "react";
import type Ionicons from "@expo/vector-icons/Ionicons";
import type { ThemeColors } from "@mobile/lib/theme";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";

export const WATCH_STATUS_ORDER = [
  "WATCHING",
  "WANNA_WATCH",
  "WATCHED",
  "ON_HOLD",
  "STOP_WATCHING",
] as const satisfies readonly WatchState[];

export const WATCH_STATUS_PRESENTATION = {
  WATCHING: { icon: "play", colorKey: "statusWatching" },
  WANNA_WATCH: { icon: "calendar", colorKey: "statusWannaWatch" },
  WATCHED: { icon: "checkmark", colorKey: "statusWatched" },
  ON_HOLD: { icon: "pause", colorKey: "statusOnHold" },
  STOP_WATCHING: { icon: "close", colorKey: "statusStopWatching" },
} as const satisfies Record<
  WatchState,
  { icon: ComponentProps<typeof Ionicons>["name"]; colorKey: keyof ThemeColors }
>;

export function watchStatusColor(
  colors: ThemeColors,
  state: WatchState,
): string {
  return colors[WATCH_STATUS_PRESENTATION[state].colorKey];
}
