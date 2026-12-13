import { describe, it, expect } from "vitest";
import { annictExchangeNativeSchema, annictExchangeWebSchema } from "./schema";

describe("annictExchangeNativeSchema", () => {
  it("deep link の redirect_uri を受け入れる", () => {
    expect(
      annictExchangeNativeSchema.safeParse({
        code: "abc",
        redirectUri: "animeishi://annict",
      }).success,
    ).toBe(true);
  });

  it("Web (http/https) の redirect_uri は拒否する（トークンを応答に載せないため）", () => {
    for (const redirectUri of [
      "https://animeishi.uomi.dev/annict",
      "http://localhost:8081/annict",
    ]) {
      expect(
        annictExchangeNativeSchema.safeParse({ code: "abc", redirectUri })
          .success,
      ).toBe(false);
    }
  });

  it("URI 形式でない redirect_uri を拒否する", () => {
    expect(
      annictExchangeNativeSchema.safeParse({
        code: "abc",
        redirectUri: "not a uri",
      }).success,
    ).toBe(false);
  });

  it("code が空文字なら拒否する", () => {
    expect(
      annictExchangeNativeSchema.safeParse({
        code: "",
        redirectUri: "animeishi://annict",
      }).success,
    ).toBe(false);
  });
});

describe("annictExchangeWebSchema", () => {
  it("Web (http) の redirect_uri を受け入れる", () => {
    expect(
      annictExchangeWebSchema.safeParse({
        code: "abc",
        redirectUri: "http://localhost:8081/annict",
      }).success,
    ).toBe(true);
  });
});
