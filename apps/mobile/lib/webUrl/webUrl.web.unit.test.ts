// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

async function importWebUrl() {
  vi.resetModules();
  return (await import("@mobile/lib/webUrl/webUrl.web")).webUrl;
}

describe("webUrl (web)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("EXPO_PUBLIC_WEB_URL があればそれを使う", async () => {
    vi.stubEnv("EXPO_PUBLIC_WEB_URL", "https://animeishi.uomi.dev/");
    expect(await importWebUrl()).toBe("https://animeishi.uomi.dev");
  });

  it("未設定なら実行中のオリジンを使う（PR プレビュー等）", async () => {
    vi.stubEnv("EXPO_PUBLIC_WEB_URL", undefined);
    expect(await importWebUrl()).toBe(window.location.origin);
  });
});
