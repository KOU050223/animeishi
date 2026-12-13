import { describe, expect, it } from "vitest";
import {
  SERVER_TRACKED_EVENTS,
  TRACKED_EVENTS,
  TRACK_EVENT_ATTRS,
  trackEventAttributes,
} from "./events";
import { EventRateLimiter } from "./rateLimit";

describe("TRACKED_EVENTS", () => {
  it("イベント名は（サーバー送信分を含めて）一意で snake_case", () => {
    const all = [...TRACKED_EVENTS, ...SERVER_TRACKED_EVENTS];
    expect(new Set(all).size).toBe(all.length);
    for (const name of all) {
      expect(name).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  it("共通属性キーは重複しない", () => {
    const values = Object.values(TRACK_EVENT_ATTRS);
    expect(new Set(values).size).toBe(values.length);
  });
});

describe("EventRateLimiter", () => {
  it("上限までは許可し、超過分を拒否する", () => {
    const limiter = new EventRateLimiter(3, 60_000);
    for (let i = 0; i < 3; i++) {
      expect(limiter.tryConsume("event_a", 1_000)).toBe(true);
    }
    expect(limiter.tryConsume("event_a", 1_000)).toBe(false);
  });

  it("イベント名ごとに独立してカウントする", () => {
    const limiter = new EventRateLimiter(1, 60_000);
    expect(limiter.tryConsume("event_a", 1_000)).toBe(true);
    expect(limiter.tryConsume("event_a", 1_000)).toBe(false);
    expect(limiter.tryConsume("event_b", 1_000)).toBe(true);
  });

  it("ウィンドウを過ぎた記録は数えない", () => {
    const limiter = new EventRateLimiter(1, 60_000);
    expect(limiter.tryConsume("event_a", 1_000)).toBe(true);
    expect(limiter.tryConsume("event_a", 30_000)).toBe(false);
    expect(limiter.tryConsume("event_a", 62_000)).toBe(true);
  });

  it("reset でカウントを初期化する", () => {
    const limiter = new EventRateLimiter(1, 60_000);
    expect(limiter.tryConsume("event_a", 1_000)).toBe(true);
    limiter.reset();
    expect(limiter.tryConsume("event_a", 1_000)).toBe(true);
  });
});

describe("trackEventAttributes", () => {
  it("キーを snake_case の属性名にし、数値は文字列にして、undefined は落とす", () => {
    expect(
      trackEventAttributes({ runType: "initial", succeeded: 3, failed: 0, surface: undefined }),
    ).toEqual({ run_type: "initial", succeeded: "3", failed: "0" });
  });
});
