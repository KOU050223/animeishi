import { describe, expect, it, vi } from "vitest";
import * as ExpoHaptics from "expo-haptics";
import { stampImpact as nativeImpact } from "./stampImpact.native";
import { stampImpact as webImpact } from "./stampImpact.web";

vi.mock("expo-haptics", () => ({
  impactAsync: vi.fn(),
  ImpactFeedbackStyle: { Medium: "medium" },
}));

describe("stampImpact", () => {
  it("native では medium の impact を鳴らす", () => {
    nativeImpact();

    expect(ExpoHaptics.impactAsync).toHaveBeenCalledWith("medium");
  });

  it("web では何もしない", () => {
    expect(() => webImpact()).not.toThrow();
  });
});
