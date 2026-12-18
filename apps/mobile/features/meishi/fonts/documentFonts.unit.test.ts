import { describe, expect, it } from "vitest";
import {
  collectDocumentFontRequests,
  documentFontRequestsKey,
  fontWeightToRn,
} from "./documentFonts";
import type {
  MeishiDocument,
  MeishiRenderContext,
} from "@mobile/features/meishi/types";

const baseDoc: MeishiDocument = {
  version: 1,
  canvas: {
    aspectRatio: 1.6,
    background: { kind: "solid", color: "#ffffff" },
  },
  elements: [],
};

describe("documentFonts", () => {
  it("システムフォントのみのドキュメントは要求が空になる", () => {
    const doc: MeishiDocument = {
      ...baseDoc,
      elements: [
        {
          id: "t1",
          type: "text",
          transform: { x: 0, y: 0, width: 0.5, height: 0.1, rotation: 0 },
          text: "テスト",
          source: "custom",
          fontSize: 18,
          fontFamily: "system",
          fontWeight: "bold",
          fontStyle: "normal",
          color: "#000000",
          align: "left",
        },
      ],
    };
    expect(collectDocumentFontRequests(doc)).toEqual([]);
  });

  it("テキストと各種バッジの書体・ウェイトを統合し、Klee One の太字は 600・単一ウェイト書体は 400 に解決する", () => {
    const doc: MeishiDocument = {
      ...baseDoc,
      elements: [
        {
          id: "t1",
          type: "text",
          transform: { x: 0, y: 0, width: 0.5, height: 0.1, rotation: 0 },
          text: "名前",
          source: "username",
          fontSize: 22,
          fontFamily: "kleeOne",
          fontWeight: "bold",
          fontStyle: "normal",
          color: "#000000",
          align: "left",
        },
        {
          id: "t2",
          type: "text",
          transform: { x: 0, y: 0.2, width: 0.5, height: 0.1, rotation: 0 },
          text: "ドットの文字",
          source: "custom",
          fontSize: 16,
          fontFamily: "dotGothic16",
          fontWeight: "black",
          fontStyle: "normal",
          color: "#000000",
          align: "left",
        },
        {
          id: "b1",
          type: "analysisBadge",
          transform: { x: 0, y: 0.4, width: 0.5, height: 0.2, rotation: 0 },
          content: "epithetAndGenres",
          fontSize: 16,
          fontWeight: "bold",
          fontFamily: "notoSansJp",
          color: "#ffffff",
          bgColor: "#000000",
        },
      ],
    };
    const ctx: MeishiRenderContext = {
      profile: { username: "アリス" },
      analysis: { epithet: "作画勢", recommendedGenres: ["SF"] },
    };

    const requests = collectDocumentFontRequests(doc, ctx);
    expect(requests).toEqual([
      { family: "kleeOne", weight: 600, text: "アスリ" },
      { family: "dotGothic16", weight: 400, text: "のットド字文" },
      { family: "notoSansJp", weight: 700, text: "作勢画" },
      { family: "notoSansJp", weight: 400, text: "FS" },
    ]);
    expect(documentFontRequestsKey(requests)).toContain("kleeOne:600:");
  });

  it("fontWeightToRn が normal / bold / black を数値文字列へ変換する", () => {
    expect(fontWeightToRn("normal")).toBe("400");
    expect(fontWeightToRn("bold")).toBe("700");
    expect(fontWeightToRn("black")).toBe("900");
  });
});
