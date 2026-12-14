import { describe, expect, it } from "vitest";
import {
  PENDING_RETURN_TTL_MS,
  isReturnablePath,
  parsePendingReturn,
  profileReturnPath,
  returnSource,
  serializePendingReturn,
  guestBrowseReturnPath,
  toReturnHref,
} from "./pendingReturn";

const NOW = 1_800_000_000_000;

describe("isReturnablePath", () => {
  it("公開プロフィールのパスだけを戻り先として許す", () => {
    expect(isReturnablePath("/user/user_2abcXYZ-9")).toBe(true);
    expect(isReturnablePath("/")).toBe(false);
    expect(isReturnablePath("/user/")).toBe(false);
    expect(isReturnablePath("/user/a/b")).toBe(false);
    expect(isReturnablePath("https://evil.example.com/user/a")).toBe(false);
    expect(isReturnablePath("//evil.example.com/user/a")).toBe(false);
    expect(isReturnablePath("/delete-account")).toBe(false);
  });
});

describe("toReturnHref", () => {
  it("公開プロフィールのパスを型付き Href に変換し、不正なパスは null を返す", () => {
    expect(toReturnHref("/user/user_2abcXYZ-9")).toEqual({
      pathname: "/user/[uid]",
      params: { uid: "user_2abcXYZ-9" },
    });
    expect(toReturnHref("/delete-account")).toBeNull();
    expect(toReturnHref("/user/")).toBeNull();
  });
});

describe("共有画面の戻り先", () => {
  it("3 種類の共有画面のパスを型付き Href に変換する", () => {
    expect(toReturnHref("/share/tier-lists/tok_A-1")).toEqual({
      pathname: "/share/tier-lists/[token]",
      params: { token: "tok_A-1" },
    });
    expect(toReturnHref("/share/work-lists/abc")).toEqual({
      pathname: "/share/work-lists/[token]",
      params: { token: "abc" },
    });
    expect(toReturnHref("/share/watch-history/abc")).toEqual({
      pathname: "/share/watch-history/[token]",
      params: { token: "abc" },
    });
  });

  it("未知の共有種別や不正なトークンは戻り先にしない", () => {
    expect(isReturnablePath("/share/unknown/abc")).toBe(false);
    expect(isReturnablePath("/share/tier-lists/")).toBe(false);
    expect(isReturnablePath("/share/tier-lists/a/b")).toBe(false);
    expect(isReturnablePath("/share/tier-lists/../x")).toBe(false);
  });

  it("guestBrowseReturnPath は共有画面と公開シーズン画面のパスだけを返す", () => {
    expect(guestBrowseReturnPath("/share/work-lists/abc")).toBe(
      "/share/work-lists/abc",
    );
    expect(guestBrowseReturnPath("/season/2025-spring")).toBe(
      "/season/2025-spring",
    );
    expect(guestBrowseReturnPath("/season/2025")).toBe("/season/2025");
    expect(guestBrowseReturnPath("/user/user_abc")).toBeNull();
    expect(guestBrowseReturnPath("/")).toBeNull();
  });

  it("公開シーズン画面のパスを型付き Href に変換し、不正なシーズンは戻り先にしない", () => {
    expect(toReturnHref("/season/2025-spring")).toEqual({
      pathname: "/season/[season]",
      params: { season: "2025-spring" },
    });
    expect(toReturnHref("/season/2025")).toEqual({
      pathname: "/season/[season]",
      params: { season: "2025" },
    });
    expect(isReturnablePath("/season/2025-fall")).toBe(false);
    expect(isReturnablePath("/season/25")).toBe(false);
    expect(isReturnablePath("/season/")).toBe(false);
  });

  it("戻り先の種類を計測用の source に変換する", () => {
    expect(returnSource("/share/work-lists/abc")).toBe("share");
    expect(returnSource("/season/2025")).toBe("season");
    expect(returnSource("/user/user_abc")).toBe("profile");
  });
});

describe("profileReturnPath", () => {
  it("uid から戻り先を作り、パスとして不正な uid は null にする", () => {
    expect(profileReturnPath("user_abc")).toBe("/user/user_abc");
    expect(profileReturnPath("../delete-account")).toBeNull();
    expect(profileReturnPath("")).toBeNull();
  });
});

describe("parsePendingReturn", () => {
  it("保存した戻り先を期限内なら取り出せる", () => {
    const raw = serializePendingReturn("/user/user_abc", NOW);
    expect(parsePendingReturn(raw, NOW + PENDING_RETURN_TTL_MS)).toBe(
      "/user/user_abc",
    );
  });

  it("期限切れ・未来時刻の記録は捨てる", () => {
    const raw = serializePendingReturn("/user/user_abc", NOW);
    expect(parsePendingReturn(raw, NOW + PENDING_RETURN_TTL_MS + 1)).toBeNull();
    expect(parsePendingReturn(raw, NOW - 1)).toBeNull();
  });

  it("壊れた値・許可外のパスは捨てる", () => {
    expect(parsePendingReturn(null, NOW)).toBeNull();
    expect(parsePendingReturn("not json", NOW)).toBeNull();
    expect(parsePendingReturn("null", NOW)).toBeNull();
    expect(
      parsePendingReturn(JSON.stringify({ path: "/user/a" }), NOW),
    ).toBeNull();
    expect(
      parsePendingReturn(serializePendingReturn("/delete-account", NOW), NOW),
    ).toBeNull();
  });
});
