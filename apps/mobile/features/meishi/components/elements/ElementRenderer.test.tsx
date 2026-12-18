import React from "react";
import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { ElementRenderer } from "@mobile/features/meishi/components/elements/ElementRenderer";
import { meishiFontLoader } from "@mobile/features/meishi/fonts/loader";
import type {
  AchievementBadgeElement,
  AnimeCollageElement,
  ImageElement,
  MeishiElement,
  MeishiRenderContext,
  TextElement,
} from "@mobile/features/meishi/types";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      Object.entries(opts ?? {}).reduce(
        (s, [k, v]) => s.replaceAll(`{{${k}}}`, String(v)),
        key,
      ),
  }),
}));

const ctx: MeishiRenderContext = {
  profile: {
    username:
      "長いユーザー名である寿限無寿限無、五劫のすり切れ、海砂利水魚の水行末 雲来末 風来末、食う寝るところに住むところ、やぶらこうじのぶらこうじ、パイポパイポ パイポのシューリンガン、シューリンガンのグーリンダイ、グーリンダイのポンポコピーのポンポコナーの、長久命の長助",
  },
};

const textElement: TextElement = {
  id: "text-1",
  type: "text",
  transform: { x: 0, y: 0, width: 0.5, height: 0.1, rotation: 0 },
  text: "テキスト",
  source: "username",
  fontSize: 24,
  fontFamily: "system",
  fontWeight: "bold",
  fontStyle: "normal",
  color: "#111827",
  align: "left",
};

const collageElement: AnimeCollageElement = {
  id: "collage-1",
  type: "animeCollage",
  transform: { x: 0, y: 0, width: 0.5, height: 0.3, rotation: 0 },
  cols: 3,
  rows: 1,
  sortBy: "recent",
  limit: 8,
  gap: 0.02,
};

const imageElement: ImageElement = {
  id: "image-1",
  type: "image",
  transform: { x: 0, y: 0, width: 0.5, height: 0.3, rotation: 0 },
  uri: "https://img.example/photo.jpg",
  source: "upload",
  shape: "rect",
  objectFit: "cover",
};

const collageCtx: MeishiRenderContext = {
  profile: {},
  animeCollageImages: ["https://img.example/auto-1.jpg"],
  animeLists: {
    watchHistory: [
      "https://img.example/watched-1.jpg",
      "https://img.example/watched-2.jpg",
    ],
    favorites: ["https://img.example/fav-1.jpg"],
    byState: {
      WATCHED: ["https://img.example/watched-1.jpg"],
      WANNA_WATCH: ["https://img.example/wanna-1.jpg"],
    },
  },
};

// RNTL 14 では UNSAFE_queryAllByType が無いため、ホストツリーを
// container.queryAll で type="Image" に絞る。
async function renderedUris(
  element: AnimeCollageElement,
  renderCtx: MeishiRenderContext,
): Promise<string[]> {
  await render(
    <ElementRenderer
      element={element}
      ctx={renderCtx}
      boxWidth={300}
      boxHeight={100}
      renderScale={1}
    />,
  );
  return screen.container
    .queryAll((node) => node.type === "Image")
    .map((img) => img.props.source.uri);
}

describe("ElementRenderer", () => {
  it("画像要素の焦点を expo-image の contentPosition に渡す", async () => {
    await render(
      <ElementRenderer
        element={{ ...imageElement, focus: { x: 0.2, y: 0.75 } }}
        ctx={{ profile: {} }}
        boxWidth={200}
        boxHeight={100}
        renderScale={1}
      />,
    );
    const image = screen.container.queryAll(
      (node) => node.props.contentPosition,
    )[0];
    expect(image?.props.contentPosition).toEqual({ left: "20%", top: "75%" });
    expect(image?.props.contentFit).toBe("cover");
    expect(image?.props.draggable).toBe(false);
  });

  it("テキストの fontSize を renderScale に合わせて縮小する", async () => {
    await render(
      <ElementRenderer
        element={textElement}
        ctx={ctx}
        boxWidth={200}
        boxHeight={80}
        renderScale={0.5}
      />,
    );

    const text = screen.container.queryAll((node) => node.type === "Text")[0];
    if (!text) throw new Error("Text が見つかりません");
    const style = StyleSheet.flatten(text.props.style);

    expect(style.fontSize).toBe(12);
  });

  it("コラージュ: listSource/state 未設定は従来の animeCollageImages を使う", async () => {
    expect(await renderedUris(collageElement, collageCtx)).toEqual([
      "https://img.example/auto-1.jpg",
    ]);
  });

  it("コラージュ: listSource=favorites はお気に入り画像を使う", async () => {
    const el: AnimeCollageElement = {
      ...collageElement,
      listSource: "favorites",
    };
    expect(await renderedUris(el, collageCtx)).toEqual([
      "https://img.example/fav-1.jpg",
    ]);
  });

  it("コラージュ: listSource=watchHistory は視聴履歴画像を使う", async () => {
    const el: AnimeCollageElement = {
      ...collageElement,
      listSource: "watchHistory",
    };
    expect(await renderedUris(el, collageCtx)).toEqual([
      "https://img.example/watched-1.jpg",
      "https://img.example/watched-2.jpg",
    ]);
  });

  it("コラージュ: state 指定時はステータス別リストを使う", async () => {
    const el: AnimeCollageElement = {
      ...collageElement,
      state: "WANNA_WATCH",
    };
    expect(await renderedUris(el, collageCtx)).toEqual([
      "https://img.example/wanna-1.jpg",
    ]);
  });

  it("コラージュ: state 指定で該当ステータスの作品がなければ空になる", async () => {
    const el: AnimeCollageElement = {
      ...collageElement,
      state: "ON_HOLD",
    };
    expect(await renderedUris(el, collageCtx)).toEqual([]);
  });

  it("コラージュ: animeLists を持たない旧コンテキストでは animeCollageImages にフォールバックする", async () => {
    const el: AnimeCollageElement = {
      ...collageElement,
      listSource: "favorites",
    };
    const legacyCtx: MeishiRenderContext = {
      profile: {},
      animeCollageImages: ["https://img.example/auto-1.jpg"],
    };
    expect(await renderedUris(el, legacyCtx)).toEqual([
      "https://img.example/auto-1.jpg",
    ]);
  });

  describe("実績バッジ（issue #415）", () => {
    const badgeElement: AchievementBadgeElement = {
      id: "badge-1",
      type: "achievementBadge",
      transform: { x: 0, y: 0, width: 0.4, height: 0.1, rotation: 0 },
      kind: "watch_count",
      fontSize: 16,
      fontWeight: "bold",
      fontFamily: "system",
      color: "#ffffff",
      bgColor: "#d97706",
    };
    const badgeCtx: MeishiRenderContext = {
      profile: {},
      achievements: [
        {
          id: "watch_count_10",
          kind: "watch_count",
          threshold: 10,
          earned: true,
        },
        {
          id: "watch_count_50",
          kind: "watch_count",
          threshold: 50,
          earned: true,
        },
        {
          id: "watch_count_100",
          kind: "watch_count",
          threshold: 100,
          earned: false,
        },
      ],
    };

    async function renderedText(
      element: AchievementBadgeElement,
      renderCtx: MeishiRenderContext,
    ) {
      await render(
        <ElementRenderer
          element={element}
          ctx={renderCtx}
          boxWidth={200}
          boxHeight={40}
          renderScale={1}
        />,
      );
      return screen.container
        .queryAll((node) => node.type === "Text")
        .map((n) => n.props.children)
        .join("");
    }

    it("獲得済みの最高段の名前を表示する", async () => {
      expect(await renderedText(badgeElement, badgeCtx)).toBe("視聴 50 作品");
    });

    it("未獲得なら（未獲得）付きで表示する", async () => {
      const unearnedCtx: MeishiRenderContext = {
        profile: {},
        achievements: [
          {
            id: "watch_count_10",
            kind: "watch_count",
            threshold: 10,
            earned: false,
          },
        ],
      };
      expect(await renderedText(badgeElement, unearnedCtx)).toBe(
        "視聴 10 作品（未獲得）",
      );
    });

    it("実績データが無いコンテキストでも描画できる", async () => {
      expect(
        await renderedText(
          { ...badgeElement, kind: "season_completion" },
          { profile: {} },
        ),
      ).toBe("今期完走（未獲得）");
    });
  });

  describe("hideUnsetFields（issue #591。公開一覧で未設定欄を隠す）", () => {
    const bioElement: TextElement = {
      ...textElement,
      id: "bio-1",
      text: "自己紹介",
      source: "bio",
    };
    const avatarElement: ImageElement = {
      ...imageElement,
      id: "avatar-1",
      uri: "",
      source: "avatar",
    };

    function renderElement(
      element: MeishiElement,
      renderCtx: MeishiRenderContext,
    ) {
      return render(
        <ElementRenderer
          element={element}
          ctx={renderCtx}
          boxWidth={200}
          boxHeight={40}
          renderScale={1}
        />,
      );
    }

    it("bio 未設定でも既定ではプレースホルダーの文言を出す", async () => {
      await renderElement(bioElement, { profile: {} });
      expect(screen.getByText("自己紹介")).toBeTruthy();
    });

    it("hideUnsetFields では bio 未設定の欄を描画しない", async () => {
      const rendered = await renderElement(bioElement, {
        profile: {},
        hideUnsetFields: true,
      });
      expect(rendered.container.children).toHaveLength(0);
    });

    it("hideUnsetFields でも bio が設定済みなら値を出す", async () => {
      await renderElement(bioElement, {
        profile: { bio: "アニメ好きです" },
        hideUnsetFields: true,
      });
      expect(screen.getByText("アニメ好きです")).toBeTruthy();
    });

    it("hideUnsetFields では画像未設定の欄を描画しない", async () => {
      const rendered = await renderElement(avatarElement, {
        profile: {},
        hideUnsetFields: true,
      });
      expect(rendered.container.children).toHaveLength(0);
    });

    it("画像未設定でも既定ではプレースホルダーを出す", async () => {
      await renderElement(avatarElement, { profile: {} });
      expect(screen.getByText("画像")).toBeTruthy();
    });
  });

  it("カスタム書体は読み込み前システムフォントで描画し、読み込み完了後に実書体を反映する", async () => {
    meishiFontLoader.resetForTest();
    let resolveLoad!: (ok: boolean) => void;
    const loadSpy = jest.spyOn(meishiFontLoader, "load").mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const isLoadedSpy = jest
      .spyOn(meishiFontLoader, "isLoaded")
      .mockReturnValue(false);
    const resolveStyleSpy = jest
      .spyOn(meishiFontLoader, "resolveStyle")
      .mockImplementation(() => ({
        fontFamily: undefined,
        fontWeight: "700",
      }));

    try {
      const kleeEl: TextElement = {
        ...textElement,
        fontFamily: "kleeOne",
        fontWeight: "bold",
      };
      await render(
        <ElementRenderer
          element={kleeEl}
          ctx={ctx}
          boxWidth={200}
          boxHeight={80}
          renderScale={1}
        />,
      );

      expect(loadSpy).toHaveBeenCalledWith(
        expect.objectContaining({ family: "kleeOne", weight: 600 }),
      );
      const beforeText = screen.container.queryAll(
        (node) => node.type === "Text",
      )[0];
      expect(
        StyleSheet.flatten(beforeText?.props.style).fontFamily,
      ).toBeUndefined();

      resolveStyleSpy.mockImplementation(() => ({
        fontFamily: "meishi-klee-one-600",
        fontWeight: undefined,
      }));
      resolveLoad(true);
      await render(
        <ElementRenderer
          element={kleeEl}
          ctx={ctx}
          boxWidth={200}
          boxHeight={80}
          renderScale={1}
        />,
      );
      const afterText = screen.container.queryAll(
        (node) => node.type === "Text",
      )[0];
      expect(StyleSheet.flatten(afterText?.props.style)).toEqual(
        expect.objectContaining({
          fontFamily: "meishi-klee-one-600",
          fontWeight: undefined,
        }),
      );
    } finally {
      loadSpy.mockRestore();
      isLoadedSpy.mockRestore();
      resolveStyleSpy.mockRestore();
      meishiFontLoader.resetForTest();
    }
  });

  it("未知の要素種別は描画を省略してもエラーにしない", async () => {
    const unknown = {
      id: "future-1",
      type: "futureElement",
      transform: { x: 0, y: 0, width: 0.4, height: 0.1, rotation: 0 },
    } as unknown as MeishiElement;
    const rendered = await render(
      <ElementRenderer
        element={unknown}
        ctx={{ profile: {} }}
        boxWidth={200}
        boxHeight={40}
        renderScale={1}
      />,
    );
    expect(rendered.container.children).toHaveLength(0);
  });
});
