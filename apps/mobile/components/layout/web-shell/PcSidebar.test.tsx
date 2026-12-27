import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { PcSidebar } from "./PcSidebar";

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ navigate: mockNavigate }),
}));

let mockFriendRequestCount = 0;
jest.mock("@mobile/features/friend-requests/useFriendRequests", () => ({
  useReceivedFriendRequestCount: () => mockFriendRequestCount,
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockFriendRequestCount = 0;
});

describe("PcSidebar", () => {
  it("主要 4 タブとフッターの設定・機能一覧を表示し、タップで遷移する", async () => {
    await render(<PcSidebar activeKey="home" />);

    expect(screen.getByTestId("pc-sidebar")).toBeTruthy();
    expect(
      screen.getByTestId("pc-sidebar-home").props.accessibilityState,
    ).toEqual({
      selected: true,
    });

    await fireEvent.press(screen.getByTestId("pc-sidebar-library"));
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/library");

    await fireEvent.press(screen.getByTestId("pc-sidebar-hiroba"));
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/hiroba");

    await fireEvent.press(screen.getByTestId("pc-sidebar-meishicho"));
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/meishicho");

    await fireEvent.press(screen.getByTestId("pc-sidebar-card"));
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/card");

    await fireEvent.press(screen.getByTestId("pc-sidebar-settings"));
    expect(mockNavigate).toHaveBeenCalledWith("/settings");

    await fireEvent.press(screen.getByTestId("pc-sidebar-changelog"));
    expect(mockNavigate).toHaveBeenCalledWith("/changelog");
  });

  it("フレンド申請があるときだけ名刺帳の項目にバッジを表示する", async () => {
    const { rerender } = await render(<PcSidebar activeKey="home" />);
    expect(screen.queryByTestId("pc-sidebar-meishicho-badge")).toBeNull();

    mockFriendRequestCount = 3;
    await rerender(<PcSidebar activeKey="card" />);
    expect(screen.getByTestId("pc-sidebar-meishicho-badge")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
  });
});
