import React from "react";
import { Platform } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import HirobaScreen from "@mobile/app/(tabs)/hiroba/index";

jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 96,
}));

let mockParams: { section?: string; target?: string } = {};
const mockSetParams = jest.fn((p: Record<string, string>) => {
  mockParams = { ...mockParams, ...p };
});
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ setParams: mockSetParams }),
}));

jest.mock("@mobile/components/hiroba/CreateSection", () => ({
  CreateSection: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, { testID: "section-create" });
  },
}));
jest.mock("@mobile/components/hiroba/DiscoverSection", () => ({
  DiscoverSection: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, { testID: "section-discover" });
  },
}));

beforeEach(() => {
  mockParams = {};
  mockSetParams.mockClear();
  Object.defineProperty(Platform, "OS", { value: "ios" });
});

describe("HirobaScreen", () => {
  it("初期表示はつくるセクション", async () => {
    await render(<HirobaScreen />);

    expect(screen.getByTestId("section-create")).toBeTruthy();
    expect(screen.queryByTestId("section-discover")).toBeNull();
  });

  it("セグメント操作は URL の section を更新して公開一覧セクションに切り替わる", async () => {
    const { rerender } = await render(<HirobaScreen />);

    await fireEvent.press(screen.getByTestId("hiroba-section-discover"));
    expect(mockSetParams).toHaveBeenCalledWith({ section: "discover" });
    await rerender(<HirobaScreen />);
    expect(screen.getByTestId("section-discover")).toBeTruthy();
    expect(screen.queryByTestId("section-create")).toBeNull();

    await fireEvent.press(screen.getByTestId("hiroba-section-create"));
    expect(mockSetParams).toHaveBeenCalledWith({ section: "create" });
    await rerender(<HirobaScreen />);
    expect(screen.getByTestId("section-create")).toBeTruthy();
  });

  it("?section=discover でみつけるセクションを開く（issue #533 の導線）", async () => {
    mockParams = { section: "discover" };
    await render(<HirobaScreen />);

    expect(screen.getByTestId("section-discover")).toBeTruthy();
    expect(screen.queryByTestId("section-create")).toBeNull();
  });

  it("未知の section 値は無視してつくるセクションを開く", async () => {
    mockParams = { section: "unknown" };
    await render(<HirobaScreen />);

    expect(screen.getByTestId("section-create")).toBeTruthy();
  });

  it("透過ヘッダー分の上端余白を取る（iOS）", async () => {
    await render(<HirobaScreen />);

    expect(screen.getByTestId("hiroba-screen")).toHaveStyle({
      paddingTop: 96,
    });
  });

  it("不透明ヘッダーの Android では上端余白を取らない", async () => {
    Object.defineProperty(Platform, "OS", { value: "android" });
    await render(<HirobaScreen />);

    expect(screen.getByTestId("hiroba-screen")).toHaveStyle({
      paddingTop: 0,
    });
  });
});
