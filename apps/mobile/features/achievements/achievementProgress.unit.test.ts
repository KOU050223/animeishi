import { describe, expect, it } from "vitest";
import {
  achievementProgressRatio,
  selectNearlyEarnedAchievements,
} from "./achievementProgress";
import type { Achievement } from "./types";

const makeAchievement = (overrides: Partial<Achievement>): Achievement => ({
  id: "a1",
  kind: "watch_count",
  threshold: 100,
  earned: false,
  available: true,
  progress: { current: 0, target: 100 },
  ...overrides,
});

describe("achievementProgress", () => {
  it("達成率を 0..1 の範囲で計算する", () => {
    expect(
      achievementProgressRatio(
        makeAchievement({ progress: { current: 50, target: 100 } }),
      ),
    ).toBe(0.5);
    expect(
      achievementProgressRatio(
        makeAchievement({
          earned: true,
          progress: { current: 0, target: null },
        }),
      ),
    ).toBe(1);
    expect(
      achievementProgressRatio(
        makeAchievement({ progress: { current: 150, target: 100 } }),
      ),
    ).toBe(1);
    expect(
      achievementProgressRatio(
        makeAchievement({ progress: { current: 0, target: null } }),
      ),
    ).toBe(0);
  });

  it("未獲得かつ目標のある実績を達成率の高い順に最大 3 件返す", () => {
    const list: Achievement[] = [
      makeAchievement({
        id: "earned",
        earned: true,
        progress: { current: 100, target: 100 },
      }),
      makeAchievement({
        id: "unavailable",
        available: false,
        progress: { current: 90, target: 100 },
      }),
      makeAchievement({
        id: "no-target",
        kind: "season_completion",
        threshold: null,
        progress: { current: 0, target: null },
      }),
      makeAchievement({
        id: "w500",
        threshold: 500,
        progress: { current: 412, target: 500 },
      }),
      makeAchievement({
        id: "s12",
        kind: "record_streak",
        threshold: 12,
        progress: { current: 9, target: 12 },
      }),
      makeAchievement({
        id: "w1000",
        threshold: 1000,
        progress: { current: 412, target: 1000 },
      }),
      makeAchievement({
        id: "s26",
        kind: "record_streak",
        threshold: 26,
        progress: { current: 12, target: 26 },
      }),
    ];

    const result = selectNearlyEarnedAchievements(list);
    expect(result.map((a) => a.id)).toEqual(["w500", "s12", "s26"]);
  });

  it("同じ達成率のときは目標値が小さい実績を優先する", () => {
    const list: Achievement[] = [
      makeAchievement({ id: "w500", progress: { current: 0, target: 500 } }),
      makeAchievement({ id: "w10", progress: { current: 0, target: 10 } }),
      makeAchievement({ id: "w100", progress: { current: 0, target: 100 } }),
    ];
    expect(selectNearlyEarnedAchievements(list, 2).map((a) => a.id)).toEqual([
      "w10",
      "w100",
    ]);
  });
});
