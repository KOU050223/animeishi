import { render, screen } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
import { WatchStatusPicker } from "./WatchStatusPicker.web";

describe("WatchStatusPicker.web", () => {
  it("ダイアログに作品名を含むアクセシブルな名前を付ける", async () => {
    const anchorRef = {
      current: {
        measureInWindow: (callback: MeasureCallback) =>
          callback(10, 20, 100, 24),
      } as ViewInstance,
    };

    await render(
      <WatchStatusPicker
        visible
        anchorRef={anchorRef}
        work={{ annictWorkId: 42, title: "テストアニメ", hostedImageUrl: null }}
        currentState="WATCHING"
        onClose={() => {}}
        onSelect={() => {}}
        onClear={() => {}}
        onOpenDetails={() => {}}
        testID="status-picker"
      />,
    );

    expect(
      screen.getByLabelText("テストアニメの視聴ステータスの選択"),
    ).toBeTruthy();
  });
});

type MeasureCallback = (
  x: number,
  y: number,
  width: number,
  height: number,
) => void;
