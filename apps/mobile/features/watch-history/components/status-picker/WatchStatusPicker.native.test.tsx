import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react-native";
import { WatchStatusPicker } from "./WatchStatusPicker.native";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 700,
    height: 300,
    scale: 2,
    fontScale: 1,
  }),
}));

jest.mock("@mobile/components/ui/bottom-sheet", () => {
  const ActualReact = require("react");
  const { View: ActualView } = require("react-native");
  return {
    BottomSheet: (props: { visible: boolean; children: ReactNode }) =>
      props.visible
        ? ActualReact.createElement(ActualView, null, props.children)
        : null,
  };
});

describe("WatchStatusPicker.native", () => {
  it("短い表示領域では内容を画面高さに制限した ScrollView に入れる", async () => {
    await render(
      <WatchStatusPicker
        visible
        anchorRef={{ current: null }}
        work={{ annictWorkId: 42, title: "テストアニメ", hostedImageUrl: null }}
        currentState="WATCHING"
        onClose={() => {}}
        onSelect={() => {}}
        onClear={() => {}}
        onOpenDetails={() => {}}
        testID="status-picker"
      />,
    );

    const scrolls = screen.container.queryAll(
      (node) => node.props?.contentContainerClassName === "px-5 pt-4 pb-8",
    );
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0]?.props.style).toEqual({ maxHeight: 210 });
    expect(screen.getByTestId("status-picker-clear")).toBeTruthy();
    expect(screen.getByTestId("status-picker-open-details")).toBeTruthy();
  });
});
