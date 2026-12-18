import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildSitemapXml,
  finalizeWebDist,
  isKeptWebHtml,
} from "./prune-web-html.mjs";

let dist: string;

beforeEach(() => {
  dist = mkdtempSync(path.join(tmpdir(), "prune-web-html-"));
});

afterEach(() => {
  rmSync(dist, { recursive: true, force: true });
});

function addFile(rel: string, content = "<html></html>") {
  const full = path.join(dist, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
}

describe("isKeptWebHtml", () => {
  it("公開ページと具体シーズン HTML を残し、テンプレートや非公開ルートは除外する", () => {
    expect(isKeptWebHtml("index.html")).toBe(true);
    expect(isKeptWebHtml("welcome.html")).toBe(true);
    expect(isKeptWebHtml("season/2026-autumn.html")).toBe(true);
    expect(isKeptWebHtml("season/2026-summer.html")).toBe(true);

    expect(isKeptWebHtml("season/[season].html")).toBe(false);
    expect(isKeptWebHtml("season/2026.html")).toBe(false);
    expect(isKeptWebHtml("sign-in.html")).toBe(false);
  });
});

describe("buildSitemapXml", () => {
  it("公開ページに続けて生成済みシーズンを新しい順で出力する", () => {
    const xml = buildSitemapXml(["2026-summer", "2026-autumn"]);
    expect(xml).toContain("<loc>https://animeishi.uomi.dev/welcome</loc>");
    expect(xml).toContain(
      "<loc>https://animeishi.uomi.dev/season/2026-autumn</loc>",
    );
    expect(xml).toContain(
      "<loc>https://animeishi.uomi.dev/season/2026-summer</loc>",
    );
    expect(xml.indexOf("2026-autumn")).toBeLessThan(xml.indexOf("2026-summer"));
  });
});

describe("finalizeWebDist", () => {
  it("不要な HTML とテンプレート loader を削除し、シーズン入りの sitemap.xml を出力する", async () => {
    for (const file of [
      "index.html",
      "welcome.html",
      "privacy.html",
      "terms.html",
      "support.html",
      "sign-in.html",
      "season/[season].html",
      "season/2026-autumn.html",
      "season/2026-summer.html",
      "_expo/loaders/season/[season]",
      "_expo/loaders/season/2026-autumn",
    ]) {
      addFile(file);
    }

    const result = await finalizeWebDist(dist);
    expect(result.seasonSlugs).toEqual(["2026-autumn", "2026-summer"]);

    expect(existsSync(path.join(dist, "season/2026-autumn.html"))).toBe(true);
    expect(existsSync(path.join(dist, "season/2026-summer.html"))).toBe(true);
    expect(existsSync(path.join(dist, "season/[season].html"))).toBe(false);
    expect(existsSync(path.join(dist, "sign-in.html"))).toBe(false);
    expect(existsSync(path.join(dist, "_expo/loaders/season/[season]"))).toBe(
      false,
    );
    expect(
      existsSync(path.join(dist, "_expo/loaders/season/2026-autumn")),
    ).toBe(true);

    const sitemap = readFileSync(path.join(dist, "sitemap.xml"), "utf8");
    expect(sitemap).toContain("https://animeishi.uomi.dev/welcome");
    expect(sitemap).toContain("https://animeishi.uomi.dev/season/2026-autumn");
    expect(sitemap).toContain("https://animeishi.uomi.dev/season/2026-summer");
  });

  it("生成済みシーズン HTML が 1 件も無いときはエラーで失敗する", async () => {
    for (const file of [
      "index.html",
      "welcome.html",
      "privacy.html",
      "terms.html",
      "support.html",
    ]) {
      addFile(file);
    }
    await expect(finalizeWebDist(dist)).rejects.toThrow("シーズンページ");
  });
});
