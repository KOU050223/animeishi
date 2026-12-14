import { describe, expect, it } from "vitest";
import { normalizeSeasonName, parseSeason, recentlyEndedSeason, seasonEndsAt } from "./seasonBest";

describe("parseSeason", () => {
  it("年とクールに分ける", () => {
    expect(parseSeason("2026-autumn")).toEqual({ year: 2026, key: "autumn" });
  });

  it("形式が違う文字列は null を返す", () => {
    expect(parseSeason("2026-fall")).toBeNull();
    expect(parseSeason("2026")).toBeNull();
    expect(parseSeason("26-winter")).toBeNull();
  });
});

describe("seasonEndsAt", () => {
  it("次のクールの初日 0 時（JST）を返す", () => {
    expect(seasonEndsAt("2026-winter")?.toISOString()).toBe("2026-03-31T15:00:00.000Z");
    expect(seasonEndsAt("2026-summer")?.toISOString()).toBe("2026-09-30T15:00:00.000Z");
  });

  it("秋クールの終わりは翌年 1 月 1 日", () => {
    expect(seasonEndsAt("2026-autumn")?.toISOString()).toBe("2026-12-31T15:00:00.000Z");
  });
});

describe("recentlyEndedSeason", () => {
  it("クールが終わった直後は終わったクールを返す", () => {
    expect(recentlyEndedSeason(new Date("2026-12-31T15:00:00.000Z"))).toBe("2026-autumn");
  });

  it("終わってから 14 日目までは返し、それ以降は null", () => {
    expect(recentlyEndedSeason(new Date("2027-01-14T14:59:59.999Z"))).toBe("2026-autumn");
    expect(recentlyEndedSeason(new Date("2027-01-14T15:00:00.000Z"))).toBeNull();
  });

  it("クールの途中は null", () => {
    expect(recentlyEndedSeason(new Date("2026-12-14T00:00:00.000Z"))).toBeNull();
  });

  it("JST で日付が変わった時点を境にする", () => {
    expect(recentlyEndedSeason(new Date("2026-03-31T14:59:59.999Z"))).toBeNull();
    expect(recentlyEndedSeason(new Date("2026-03-31T15:00:00.000Z"))).toBe("2026-winter");
  });
});

describe("normalizeSeasonName", () => {
  it("fall を autumn に揃える", () => {
    expect(normalizeSeasonName("2026-fall")).toBe("2026-autumn");
    expect(normalizeSeasonName("2026-spring")).toBe("2026-spring");
  });
});
