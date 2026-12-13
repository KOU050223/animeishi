import { describe, it, expect } from "vitest";
import {
  parseAllowedOrigins,
  resolveAllowedOrigin,
  type AllowedOriginsPolicy,
} from "@api/cors";

describe("parseAllowedOrigins", () => {
  it("カンマ区切りを分割し、空白と空要素を除去して allowlist を返す", () => {
    expect(
      parseAllowedOrigins(" https://a.example , ,https://b.example "),
    ).toEqual({
      kind: "allowlist",
      origins: ["https://a.example", "https://b.example"],
    });
  });

  it("undefined / 空文字は開発用の allow_all_for_dev になる", () => {
    expect(parseAllowedOrigins(undefined)).toEqual({
      kind: "allow_all_for_dev",
    });
    expect(parseAllowedOrigins("")).toEqual({ kind: "allow_all_for_dev" });
  });
});

describe("resolveAllowedOrigin", () => {
  const prod = "https://animeishi-web-production.uozumi05.workers.dev";
  const preview =
    "https://abc123-animeishi-web-production.uozumi05.workers.dev";
  const custom = "https://animeishi.uomi.dev";
  const local = "http://localhost:8081";

  const allowlist = (origins: string[]): AllowedOriginsPolicy => ({
    kind: "allowlist",
    origins,
  });

  it("allow_all_for_dev なら全オリジンを許可する（開発用）", () => {
    const devPolicy: AllowedOriginsPolicy = { kind: "allow_all_for_dev" };
    expect(resolveAllowedOrigin(prod, devPolicy)).toBe(prod);
    expect(resolveAllowedOrigin("https://evil.example", devPolicy)).toBe(
      "https://evil.example",
    );
  });

  it("完全一致するオリジンを許可する", () => {
    const policy = allowlist([prod, custom, local]);
    expect(resolveAllowedOrigin(prod, policy)).toBe(prod);
    expect(resolveAllowedOrigin(custom, policy)).toBe(custom);
    expect(resolveAllowedOrigin(local, policy)).toBe(local);
  });

  it("一致しないオリジンは null を返す", () => {
    const policy = allowlist([prod, custom]);
    expect(resolveAllowedOrigin("https://evil.example", policy)).toBeNull();
    expect(
      resolveAllowedOrigin("http://localhost:3000", allowlist([local])),
    ).toBeNull();
  });

  it("ワイルドカード（*-...）はサフィックス一致でプレビュー URL を許可する", () => {
    const policy = allowlist([
      "*-animeishi-web-production.uozumi05.workers.dev",
    ]);
    expect(resolveAllowedOrigin(preview, policy)).toBe(preview);
  });

  it("ワイルドカードのサフィックスに一致しないオリジンは弾く", () => {
    const policy = allowlist([
      "*-animeishi-web-production.uozumi05.workers.dev",
    ]);
    expect(
      resolveAllowedOrigin(
        "https://abc-animeishi-web-production.evil.workers.dev",
        policy,
      ),
    ).toBeNull();
  });

  it("完全一致とワイルドカードを混在できる", () => {
    const policy = allowlist([
      custom,
      local,
      "*-animeishi-web-production.uozumi05.workers.dev",
    ]);
    expect(resolveAllowedOrigin(custom, policy)).toBe(custom);
    expect(resolveAllowedOrigin(preview, policy)).toBe(preview);
    expect(resolveAllowedOrigin("https://evil.example", policy)).toBeNull();
  });
});
