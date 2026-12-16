import { describe, expect, it } from "vitest";
import { colors } from "@mobile/lib/theme/colors";
import {
  WATCH_STATUS_ORDER,
  WATCH_STATUS_PRESENTATION,
  watchStatusColor,
} from "./watchStatusPresentation";

describe("watchStatusPresentation", () => {
  it("選択 UI の状態順は視聴中・視聴予定・視聴済・一時停止・断念", () => {
    expect(WATCH_STATUS_ORDER).toEqual([
      "WATCHING",
      "WANNA_WATCH",
      "WATCHED",
      "ON_HOLD",
      "STOP_WATCHING",
    ]);
  });

  it.each([
    ["WATCHING", "play", colors.light.statusWatching],
    ["WANNA_WATCH", "calendar", colors.light.statusWannaWatch],
    ["WATCHED", "checkmark", colors.light.statusWatched],
    ["ON_HOLD", "pause", colors.light.statusOnHold],
    ["STOP_WATCHING", "close", colors.light.statusStopWatching],
  ] as const)("%s は指定のアイコンと色を返す", (state, icon, color) => {
    expect(WATCH_STATUS_PRESENTATION[state].icon).toBe(icon);
    expect(watchStatusColor(colors.light, state)).toBe(color);
  });
});
