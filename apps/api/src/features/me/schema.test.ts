import { describe, it, expect } from "vitest";
import { profileUpdateSchema, VALID_GENRES } from "./schema";

describe("profileUpdateSchema", () => {
  it("全フィールド省略（空オブジェクト）を受け入れる", () => {
    expect(profileUpdateSchema.safeParse({}).success).toBe(true);
  });

  it("有効なプロフィール更新を受け入れる", () => {
    expect(
      profileUpdateSchema.safeParse({
        username: "newname",
        selectedGenres: ["アクション", "SF"],
        isPublic: true,
      }).success,
    ).toBe(true);
  });

  it("有効なbioを受け入れる", () => {
    expect(
      profileUpdateSchema.safeParse({ bio: "好きなアニメを集めています" })
        .success,
    ).toBe(true);
  });

  it("無効なジャンルを含む場合を拒否する", () => {
    expect(
      profileUpdateSchema.safeParse({
        selectedGenres: ["無効なジャンル"],
      }).success,
    ).toBe(false);
  });

  it("16個以上のジャンルを拒否する", () => {
    expect(
      profileUpdateSchema.safeParse({
        selectedGenres: [...VALID_GENRES, "アクション"],
      }).success,
    ).toBe(false);
  });

  it("15個のジャンルを受け入れる", () => {
    expect(
      profileUpdateSchema.safeParse({
        selectedGenres: [...VALID_GENRES],
      }).success,
    ).toBe(true);
  });

  it("1文字のusernameを拒否する", () => {
    expect(profileUpdateSchema.safeParse({ username: "a" }).success).toBe(
      false,
    );
  });

  it("21文字以上のusernameを拒否する", () => {
    expect(
      profileUpdateSchema.safeParse({ username: "a".repeat(21) }).success,
    ).toBe(false);
  });

  it("@を含むusernameを受け入れる", () => {
    expect(
      profileUpdateSchema.safeParse({ username: "kou050223@メイン垢" }).success,
    ).toBe(true);
  });

  it("許可されていない記号を含むusernameを拒否する", () => {
    expect(profileUpdateSchema.safeParse({ username: "user!" }).success).toBe(
      false,
    );
  });

  it("予約語 admin をusernameとして拒否する", () => {
    expect(profileUpdateSchema.safeParse({ username: "admin" }).success).toBe(
      false,
    );
  });

  it("501文字以上のbioを拒否する", () => {
    expect(
      profileUpdateSchema.safeParse({ bio: "あ".repeat(501) }).success,
    ).toBe(false);
  });

  it("不適切な言葉を含むbioを拒否する", () => {
    expect(profileUpdateSchema.safeParse({ bio: "死ねと思う" }).success).toBe(
      false,
    );
  });

  it("URLを含むfavoriteQuoteを拒否する", () => {
    expect(
      profileUpdateSchema.safeParse({
        favoriteQuote: "見てhttps://example.com",
      }).success,
    ).toBe(false);
  });

  describe("handle", () => {
    it("英小文字・数字・アンダースコア 3〜20 文字を受け入れる", () => {
      expect(
        profileUpdateSchema.safeParse({ handle: "uomi_050223" }).success,
      ).toBe(true);
    });

    it.each([
      ["ab", "handle_too_short"],
      ["a".repeat(21), "handle_too_long"],
      ["Upper", "handle_invalid_chars"],
      ["user!", "handle_invalid_chars"],
      ["user", "handle_reserved"],
    ])("%s は %s を返す", (handle, code) => {
      const result = profileUpdateSchema.safeParse({ handle });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]).toMatchObject({
          params: { code },
        });
      }
    });
  });
});
