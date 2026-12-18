import { describe, expect, it } from "vitest";
import {
  ALLOWED_MEISHI_FONT_FILES,
  MEISHI_CUSTOM_FONT_DEFINITIONS,
  googleFontsCssUrl,
  isMeishiCustomFontFamily,
  meishiFontApiPath,
  meishiFontFileName,
  meishiFontLicenseFileName,
  meishiFontNativeName,
  resolveMeishiFontWeight,
} from "./meishiFonts";

describe("meishiFonts", () => {
  it("合意した 14 書体をすべて定義し、ID と slug が一意である", () => {
    expect(MEISHI_CUSTOM_FONT_DEFINITIONS).toHaveLength(14);
    const ids = new Set(MEISHI_CUSTOM_FONT_DEFINITIONS.map((d) => d.id));
    const slugs = new Set(MEISHI_CUSTOM_FONT_DEFINITIONS.map((d) => d.slug));
    expect(ids.size).toBe(14);
    expect(slugs.size).toBe(14);
  });

  it("ウェイトの解決は通常 400・太字 700、Klee One は 600、単一ウェイト書体は 400 になる", () => {
    expect(resolveMeishiFontWeight("notoSansJp", "normal")).toBe(400);
    expect(resolveMeishiFontWeight("notoSansJp", "bold")).toBe(700);
    expect(resolveMeishiFontWeight("notoSansJp", "black")).toBe(700);

    expect(resolveMeishiFontWeight("kleeOne", "normal")).toBe(400);
    expect(resolveMeishiFontWeight("kleeOne", "bold")).toBe(600);
    expect(resolveMeishiFontWeight("kleeOne", "black")).toBe(600);

    for (const singleWeightId of [
      "rocknRoll",
      "delaGothicOne",
      "mochiyPopOne",
      "dotGothic16",
      "yuseiMagic",
      "hachiMaruPop",
    ] as const) {
      expect(resolveMeishiFontWeight(singleWeightId, "normal")).toBe(400);
      expect(resolveMeishiFontWeight(singleWeightId, "bold")).toBe(400);
      expect(resolveMeishiFontWeight(singleWeightId, "black")).toBe(400);
    }
  });

  it("許可ファイル一覧に 22 個の TTF と 14 個の OFL ライセンスが含まれる", () => {
    const entries = [...ALLOWED_MEISHI_FONT_FILES.values()];
    const ttfFiles = entries.filter((e) => e.contentType === "font/ttf");
    const licenseFiles = entries.filter((e) => e.contentType === "text/plain; charset=utf-8");
    expect(ttfFiles).toHaveLength(22);
    expect(licenseFiles).toHaveLength(14);
    expect(ALLOWED_MEISHI_FONT_FILES.get("noto-sans-jp-400.ttf")).toEqual({
      fileName: "noto-sans-jp-400.ttf",
      r2Key: "fonts/noto-sans-jp-400.ttf",
      contentType: "font/ttf",
    });
    expect(ALLOWED_MEISHI_FONT_FILES.get("klee-one-600.ttf")).toEqual({
      fileName: "klee-one-600.ttf",
      r2Key: "fonts/klee-one-600.ttf",
      contentType: "font/ttf",
    });
    expect(ALLOWED_MEISHI_FONT_FILES.get("klee-one-700.ttf")).toBeUndefined();
    expect(ALLOWED_MEISHI_FONT_FILES.get("klee-one-OFL.txt")).toEqual({
      fileName: "klee-one-OFL.txt",
      r2Key: "fonts/klee-one-OFL.txt",
      contentType: "text/plain; charset=utf-8",
    });
  });

  it("API パス・ネイティブ登録名・Google Fonts CSS URL を組み立てる", () => {
    expect(isMeishiCustomFontFamily("system")).toBe(false);
    expect(isMeishiCustomFontFamily("dotGothic16")).toBe(true);
    expect(meishiFontFileName("mPlusRounded", 700)).toBe("m-plus-rounded-1c-700.ttf");
    expect(meishiFontLicenseFileName("mPlusRounded")).toBe("m-plus-rounded-1c-OFL.txt");
    expect(meishiFontApiPath("mPlusRounded", 700)).toBe("/fonts/m-plus-rounded-1c-700.ttf");
    expect(meishiFontNativeName("mPlusRounded", 700)).toBe("meishi-m-plus-rounded-1c-700");
    expect(googleFontsCssUrl("kleeOne", { display: "swap" })).toBe(
      "https://fonts.googleapis.com/css2?family=Klee+One:wght@400;600&display=swap",
    );
    expect(googleFontsCssUrl("notoSansJp", { weights: [700], text: "名刺" })).toBe(
      `https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@700&text=${encodeURIComponent("名刺")}`,
    );
  });
});
