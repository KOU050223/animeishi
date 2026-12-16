import { render, screen, within } from "@testing-library/react-native";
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

describe("WatchStatusPicker.native", () => {
  it("短い表示領域では BottomSheet 内の操作を画面高さに制限した ScrollView に入れる", async () => {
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
    const sheet = within(screen.getByTestId("expo-ui-rn-host"));
    expect(sheet.getByTestId("status-picker-clear")).toBeTruthy();
    expect(sheet.getByTestId("status-picker-open-details")).toBeTruthy();
  });
});
