import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { normalizeSearchText } from "@animeishi/shared";
import { describe, expect, it } from "vitest";
import { MANUAL_TITLE_ALIASES } from "./manualTitleAliases";
import { hashtagToAlias, manualTitleAliasesMigrationSql } from "./titleAliases";

const MIGRATIONS_DIR = resolve(__dirname, "../../../migrations");
const MARKER = "-- manual title aliases:";

function latestManualAliasesMigration(): { name: string; sql: string } {
  const name = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .toSorted()
    .findLast((f) =>
      readFileSync(resolve(MIGRATIONS_DIR, f), "utf8").includes(MARKER),
    );
  if (!name) throw new Error("手で足す別名を入れるマイグレーションが無い");
  const content = readFileSync(resolve(MIGRATIONS_DIR, name), "utf8");
  return { name, sql: content.slice(content.indexOf(MARKER)) };
}

describe("hashtagToAlias", () => {
  it("先頭の # と前後の空白を除く", () => {
    expect(hashtagToAlias(" #転スラ ")).toBe("転スラ");
    expect(hashtagToAlias("danmachi")).toBe("danmachi");
  });

  it("空のハッシュタグは別名にしない", () => {
    expect(hashtagToAlias(null)).toBeNull();
    expect(hashtagToAlias("")).toBeNull();
    expect(hashtagToAlias("#")).toBeNull();
  });
});

describe("MANUAL_TITLE_ALIASES", () => {
  it("同じ略称（正規化後）を 2 回書いていない", () => {
    const normalized = MANUAL_TITLE_ALIASES.map((a) =>
      normalizeSearchText(a.alias),
    );
    expect(new Set(normalized).size).toBe(normalized.length);
  });

  it("最新の反映用マイグレーションが辞書と一致する（辞書を変えたら drizzle-kit generate --custom で足し、期待値の SQL を貼る）", () => {
    const { sql } = latestManualAliasesMigration();
    expect(sql).toBe(manualTitleAliasesMigrationSql());
  });
});
