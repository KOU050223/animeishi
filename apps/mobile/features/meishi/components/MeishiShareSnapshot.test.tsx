import React, { createRef } from "react";
import { act, render } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
import { meishiFontLoader } from "@mobile/features/meishi/fonts/loader";
import { MeishiShareSnapshot } from "./MeishiShareSnapshot";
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

const baseContext: MeishiRenderContext = {
  profile: {
    username: "アリス",
    profileUrl: "https://example.com/user/u1",
  },
};

describe("MeishiShareSnapshot", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    meishiFontLoader.resetForTest();
  });

  it("システムフォントのみで画像も無ければ即座に ready になる", async () => {
    const ref = createRef<ViewInstance>();
    const onReady = jest.fn();

    await render(
      <MeishiShareSnapshot
        ref={ref}
        document={baseDoc}
        context={baseContext}
        onReady={onReady}
      />,
    );

    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("カスタム書体を使う名刺は書体のダウンロード完了を待ってから ready になる", async () => {
    let finishFonts!: (css: string | undefined) => void;
    const prepareSpy = jest
      .spyOn(meishiFontLoader, "prepareDocumentFontsForExport")
      .mockImplementation(
        () =>
          new Promise<string | undefined>((resolve) => {
            finishFonts = resolve;
          }),
      );
    jest.spyOn(meishiFontLoader, "load").mockResolvedValue(true);

    const customFontDoc: MeishiDocument = {
      ...baseDoc,
      elements: [
        {
          id: "t1",
          type: "text",
          transform: { x: 0.1, y: 0.1, width: 0.6, height: 0.2, rotation: 0 },
          text: "テスト",
          source: "username",
          fontSize: 24,
          fontFamily: "shipporiMincho",
          fontWeight: "bold",
          fontStyle: "normal",
          color: "#111827",
          align: "left",
        },
      ],
    };

    const ref = createRef<ViewInstance>();
    const onReady = jest.fn();

    await render(
      <MeishiShareSnapshot
        ref={ref}
        document={customFontDoc}
        context={baseContext}
        onReady={onReady}
      />,
    );

    expect(prepareSpy).toHaveBeenCalledWith([
      { family: "shipporiMincho", weight: 700, text: "アスリ" },
    ]);
    expect(onReady).not.toHaveBeenCalled();

    await act(async () => {
      finishFonts(undefined);
    });

    expect(onReady).toHaveBeenCalledTimes(1);
  });
});
