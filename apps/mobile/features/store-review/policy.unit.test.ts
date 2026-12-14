import { describe, expect, it } from "vitest";
import { REQUEST_INTERVAL_MS, shouldRequestStoreReview } from "./policy";

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

describe("shouldRequestStoreReview", () => {
  it("名刺交換は累計 3 回目から頼む", () => {
    for (const exchangeCount of [0, 1, 2]) {
      expect(
        shouldRequestStoreReview(
          "exchange",
          { exchangeCount, lastRequestedAt: null },
          NOW,
        ),
      ).toBe(false);
    }
    expect(
      shouldRequestStoreReview(
        "exchange",
        { exchangeCount: 3, lastRequestedAt: null },
        NOW,
      ),
    ).toBe(true);
  });

  it("Tier 表の保存は交換の回数に関係なく頼む", () => {
    expect(
      shouldRequestStoreReview(
        "tier_list",
        { exchangeCount: 0, lastRequestedAt: null },
        NOW,
      ),
    ).toBe(true);
  });

  it("前回から 30 日以内は、どちらのきっかけでも頼まない", () => {
    const state = { exchangeCount: 10, lastRequestedAt: NOW - 29 * DAY };
    expect(shouldRequestStoreReview("exchange", state, NOW)).toBe(false);
    expect(shouldRequestStoreReview("tier_list", state, NOW)).toBe(false);
  });

  it("30 日たてばまた頼む", () => {
    const state = {
      exchangeCount: 3,
      lastRequestedAt: NOW - REQUEST_INTERVAL_MS,
    };
    expect(shouldRequestStoreReview("exchange", state, NOW)).toBe(true);
    expect(shouldRequestStoreReview("tier_list", state, NOW)).toBe(true);
  });
});
