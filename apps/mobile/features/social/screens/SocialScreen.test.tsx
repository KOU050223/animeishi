import React from "react";
import { Platform } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import SocialScreen from "@mobile/app/(tabs)/social/index";

let mockParams: { section?: string } = {};
let mockFriendRequestCount = 0;
const mockSetParams = jest.fn((p: Record<string, string>) => {
  mockParams = { ...mockParams, ...p };
});
jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 96,
}));
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ setParams: mockSetParams }),
}));

jest.mock("@mobile/features/friends/components/QrSection", () => ({
  QrSection: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, { testID: "section-qr" });
  },
}));
jest.mock("@mobile/features/friends/components/FriendsSection", () => ({
  FriendsSection: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, { testID: "section-friends" });
  },
}));
jest.mock("@mobile/features/feed/components/ActivityFeedSection", () => ({
  ActivityFeedSection: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, { testID: "section-activity" });
  },
}));

jest.mock("@mobile/features/friend-requests/useFriendRequests", () => ({
  useReceivedFriendRequestCount: () => mockFriendRequestCount,
}));

beforeEach(() => {
  mockParams = {};
  mockFriendRequestCount = 0;
  mockSetParams.mockClear();
  Object.defineProperty(Platform, "OS", { value: "ios" });
});

describe("SocialScreen", () => {
  it("初期表示はアクティビティセクション", async () => {
    await render(<SocialScreen />);

    expect(screen.getByTestId("section-activity")).toBeTruthy();
    expect(screen.queryByTestId("section-qr")).toBeNull();
    expect(screen.queryByTestId("section-friends")).toBeNull();
  });

  it("セグメント操作は URL の section を更新してフレンドへ切り替わる", async () => {
    const { rerender } = await render(<SocialScreen />);

    await fireEvent.press(screen.getByTestId("social-section-friends"));
    expect(mockSetParams).toHaveBeenCalledWith({ section: "friends" });
    await rerender(<SocialScreen />);

    expect(screen.getByTestId("section-friends")).toBeTruthy();
    expect(screen.queryByTestId("section-activity")).toBeNull();
  });

  it("フレンド申請件数を翻訳済みアクセシビリティラベルに含める", async () => {
    mockFriendRequestCount = 2;
    await render(<SocialScreen />);

    expect(
      screen.getByTestId("social-section-friends").props.accessibilityLabel,
    ).toBe("フレンド、2件の通知");
  });

  it("セグメント操作は URL の section を更新して QR へ切り替わる", async () => {
    const { rerender } = await render(<SocialScreen />);

    await fireEvent.press(screen.getByTestId("social-section-qr"));
    expect(mockSetParams).toHaveBeenCalledWith({ section: "qr" });
    await rerender(<SocialScreen />);

    expect(screen.getByTestId("section-qr")).toBeTruthy();
    expect(screen.queryByTestId("section-activity")).toBeNull();
  });

  it("?section=qr で QR セクションを開く", async () => {
    mockParams = { section: "qr" };
    await render(<SocialScreen />);

    expect(screen.getByTestId("section-qr")).toBeTruthy();
  });

  it("?section=friends でフレンドセクションを開く", async () => {
    mockParams = { section: "friends" };
    await render(<SocialScreen />);

    expect(screen.getByTestId("section-friends")).toBeTruthy();
  });

  it("未知の section 値は無視してアクティビティセクションを開く", async () => {
    mockParams = { section: "unknown" };
    await render(<SocialScreen />);

    expect(screen.getByTestId("section-activity")).toBeTruthy();
  });

  it("透過ヘッダー分の上端余白を取る（iOS）", async () => {
    await render(<SocialScreen />);

    expect(screen.getByTestId("social-screen")).toHaveStyle({
      paddingTop: 96,
    });
  });

  it("不透明ヘッダーの Android では上端余白を取らない", async () => {
    Object.defineProperty(Platform, "OS", { value: "android" });
    await render(<SocialScreen />);

    expect(screen.getByTestId("social-screen")).toHaveStyle({
      paddingTop: 0,
    });
  });
});
