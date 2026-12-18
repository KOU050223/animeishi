import { describe, expect, it } from "vitest";
import {
  MEISHI_CUSTOM_FONT_DEFINITIONS,
  MEISHI_DOCUMENT_MAX_BYTES,
  type MeishiDocument,
  type MeishiElement,
  type MeishiFontFamily,
} from "./index";
import {
  meishiCardIdSchema,
  meishiCardNameSchema,
  meishiDocumentByteLength,
  meishiDocumentSchema,
} from "./meishiDocumentSchema";

const validTransform = { x: 0.1, y: 0.2, width: 0.5, height: 0.2, rotation: 0 };

function baseDoc(elements: MeishiElement[] = []): MeishiDocument {
  return {
    version: 1,
    canvas: {
      aspectRatio: 1.6,
      background: { kind: "solid", color: "#ffffff" },
    },
    elements,
  };
}

describe("meishiDocumentSchema", () => {
  it("8 種類すべての要素と 3 種類の背景をすべて受け付ける", () => {
    const allElements: MeishiElement[] = [
      {
        id: "t1",
        type: "text",
        transform: validTransform,
        text: "こんにちは",
        source: "username",
        fontSize: 20,
        fontFamily: "notoSansJp",
        fontWeight: "bold",
        fontStyle: "italic",
        color: "#111827",
        align: "center",
      },
      {
        id: "i1",
        type: "image",
        transform: validTransform,
        uri: "https://example.com/a.png",
        source: "upload",
        shape: "circle",
        objectFit: "cover",
        focus: { x: 0.5, y: 0.25 },
      },
      {
        id: "i2",
        type: "image",
        transform: validTransform,
        uri: "",
        source: "avatar",
        shape: "rounded",
        objectFit: "contain",
      },
      {
        id: "s1",
        type: "shape",
        transform: validTransform,
        shape: "rectangle",
        fill: "#4f46e5",
        stroke: "#00000000",
        strokeWidth: 2,
        cornerRadius: 12,
      },
      {
        id: "q1",
        type: "qr",
        transform: validTransform,
        source: "profile",
        data: "",
        fgColor: "#111827",
        bgColor: "#ffffff",
      },
      {
        id: "c1",
        type: "animeCollage",
        transform: validTransform,
        cols: 3,
        rows: 2,
        sortBy: "recent",
        limit: 6,
        gap: 0.01,
        listSource: "watchHistory",
        state: "WATCHED",
      },
      {
        id: "b1",
        type: "animeCountBadge",
        transform: validTransform,
        metric: "watched",
        prefix: "視聴 ",
        suffix: " 作品",
        fontSize: 16,
        fontWeight: "bold",
        fontFamily: "system",
        color: "#ffffff",
        bgColor: "#4f46e5",
      },
      {
        id: "a1",
        type: "achievementBadge",
        transform: validTransform,
        kind: "record_streak",
        fontSize: 16,
        fontWeight: "normal",
        fontFamily: "mPlusRounded",
        color: "#ffffff",
        bgColor: "#d97706",
      },
      {
        id: "an1",
        type: "analysisBadge",
        transform: validTransform,
        content: "epithetAndGenres",
        fontSize: 16,
        fontWeight: "black",
        fontFamily: "shipporiMincho",
        color: "#ffffff",
        bgColor: "#7c3aed",
      },
    ];

    expect(meishiDocumentSchema.safeParse(baseDoc(allElements)).success).toBe(true);
    expect(
      meishiDocumentSchema.safeParse({
        ...baseDoc(),
        canvas: {
          aspectRatio: 1.6,
          background: {
            kind: "gradient",
            from: "#ff9a56",
            to: "#ff5f6d",
            angle: 135,
          },
        },
      }).success,
    ).toBe(true);
    expect(
      meishiDocumentSchema.safeParse({
        ...baseDoc(),
        canvas: {
          aspectRatio: 1.6,
          background: {
            kind: "pattern",
            base: "#ffffff",
            accent: "#e5e7eb",
            pattern: "dots",
          },
        },
      }).success,
    ).toBe(true);
  });

  it("システムフォントおよび全 14 書体を受け付け、未定義の書体を拒否する", () => {
    const allFamilies: MeishiFontFamily[] = [
      "system",
      ...MEISHI_CUSTOM_FONT_DEFINITIONS.map((def) => def.id),
    ];
    expect(allFamilies).toHaveLength(15);

    for (const fontFamily of allFamilies) {
      const parsed = meishiDocumentSchema.safeParse(
        baseDoc([
          {
            id: `font-${fontFamily}`,
            type: "text",
            transform: validTransform,
            text: "あいう",
            source: "custom",
            fontSize: 18,
            fontFamily,
            fontWeight: "normal",
            fontStyle: "normal",
            color: "#111827",
            align: "left",
          },
        ]),
      );
      expect(parsed.success).toBe(true);
    }

    const invalid = meishiDocumentSchema.safeParse(
      baseDoc([
        {
          id: "font-unknown",
          type: "text",
          transform: validTransform,
          text: "あいう",
          source: "custom",
          fontSize: 18,
          fontFamily: "unknownFont" as MeishiFontFamily,
          fontWeight: "normal",
          fontStyle: "normal",
          color: "#111827",
          align: "left",
        },
      ]),
    );
    expect(invalid.success).toBe(false);
  });

  it("未知の要素 type や不正な version を拒否する", () => {
    expect(meishiDocumentSchema.safeParse({ ...baseDoc(), version: 2 }).success).toBe(false);
    expect(
      meishiDocumentSchema.safeParse({
        ...baseDoc(),
        elements: [{ id: "x", type: "unknown", transform: validTransform }],
      }).success,
    ).toBe(false);
  });

  it("不正な色コードや範囲外の座標・回転・フォントサイズを拒否する", () => {
    expect(
      meishiDocumentSchema.safeParse({
        ...baseDoc(),
        canvas: {
          aspectRatio: 1.6,
          background: { kind: "solid", color: "red" },
        },
      }).success,
    ).toBe(false);
    expect(
      meishiDocumentSchema.safeParse({
        ...baseDoc(),
        canvas: {
          aspectRatio: 1.6,
          background: { kind: "solid", color: "#fff" },
        },
      }).success,
    ).toBe(false);
    expect(
      meishiDocumentSchema.safeParse(
        baseDoc([
          {
            id: "t1",
            type: "text",
            transform: { ...validTransform, x: 1.5 },
            text: "a",
            source: "custom",
            fontSize: 18,
            fontFamily: "system",
            fontWeight: "bold",
            fontStyle: "normal",
            color: "#111827",
            align: "left",
          },
        ]),
      ).success,
    ).toBe(false);
    expect(
      meishiDocumentSchema.safeParse(
        baseDoc([
          {
            id: "t1",
            type: "text",
            transform: { ...validTransform, width: 0 },
            text: "a",
            source: "custom",
            fontSize: 18,
            fontFamily: "system",
            fontWeight: "bold",
            fontStyle: "normal",
            color: "#111827",
            align: "left",
          },
        ]),
      ).success,
    ).toBe(false);
    expect(
      meishiDocumentSchema.safeParse(
        baseDoc([
          {
            id: "t1",
            type: "text",
            transform: validTransform,
            text: "a",
            source: "custom",
            fontSize: 250,
            fontFamily: "system",
            fontWeight: "bold",
            fontStyle: "normal",
            color: "#111827",
            align: "left",
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it("javascript: などの危険な画像 URI を拒否する", () => {
    expect(
      meishiDocumentSchema.safeParse(
        baseDoc([
          {
            id: "i1",
            type: "image",
            transform: validTransform,
            uri: "javascript:alert(1)",
            source: "upload",
            shape: "rect",
            objectFit: "cover",
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it("UTF-8 で 32KB を超える document を meishi_document_too_large で拒否する", () => {
    const elements: MeishiElement[] = Array.from({ length: 40 }, (_, i) => ({
      id: `t-${i}`,
      type: "text",
      transform: validTransform,
      text: "あ".repeat(350),
      source: "custom",
      fontSize: 18,
      fontFamily: "system",
      fontWeight: "normal",
      fontStyle: "normal",
      color: "#111827",
      align: "left",
    }));
    const doc = baseDoc(elements);
    expect(meishiDocumentByteLength(doc)).toBeGreaterThan(MEISHI_DOCUMENT_MAX_BYTES);
    const parsed = meishiDocumentSchema.safeParse(doc);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const issue = parsed.error.issues[0] as {
        params?: { code?: string };
      };
      expect(issue.params?.code).toBe("meishi_document_too_large");
    }
  });
});

describe("meishiCardIdSchema & meishiCardNameSchema", () => {
  it("UUID や card-legacy を許可し、パス区切り等を拒否する", () => {
    expect(meishiCardIdSchema.safeParse("card-legacy").success).toBe(true);
    expect(meishiCardIdSchema.safeParse("550e8400-e29b-41d4-a716-446655440000").success).toBe(true);
    expect(meishiCardIdSchema.safeParse("../other").success).toBe(false);
    expect(meishiCardIdSchema.safeParse("").success).toBe(false);
  });

  it("空白だけの名前を拒否し、前後の空白をトリムする", () => {
    expect(meishiCardNameSchema.safeParse("   ").success).toBe(false);
    expect(meishiCardNameSchema.parse("  名刺 1  ")).toBe("名刺 1");
  });
});
