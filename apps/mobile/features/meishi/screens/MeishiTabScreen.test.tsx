import React from "react";
import { Platform } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import MeishiTabRoute from "@mobile/app/(tabs)/card/index";

let mockParams: { section?: string } = {};
let mockFriendRequestCount = 0;
const mockSetParams = jest.fn((p: Record<string, string>) => {
  mockParams = { ...mockParams, ...p };
});
const mockPush = jest.fn();

jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 96,
}));

jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({
      options,
    }: {
      options?: { headerRight?: () => React.ReactNode };
    }) => options?.headerRight?.() ?? null,
  },
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ setParams: mockSetParams, push: mockPush }),
  useFocusEffect: (effect: () => void) => {
    const ActualReact = require("react");
    ActualReact.useEffect(effect, [effect]);
  },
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

jest.mock("@mobile/features/friend-requests/useFriendRequests", () => ({
  useReceivedFriendRequestCount: () => mockFriendRequestCount,
}));

jest.mock("@mobile/features/meishi/components/MeishiCard", () => ({
  MeishiCard: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(
      Text,
      { testID: "meishi-card-preview" },
      "名刺プレビュー",
    );
  },
}));

jest.mock("@mobile/features/works/components", () => ({
  AnimeWorkDetailSheet: () => null,
}));

jest.mock("@mobile/features/favorites/useFavorites", () => ({
  useFavoriteIds: () => new Set<number>(),
  useToggleFavorite: () => ({ toggle: jest.fn(), isPending: false }),
}));

jest.mock("@mobile/features/me/useProfile", () => ({
  useProfile: () => ({
    data: {
      id: "user_1",
      username: "テストユーザー",
      bio: null,
      favoriteQuote: null,
      profileImageUrl: null,
      nowWatching: null,
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));

jest.mock("@mobile/features/meishi/useMeishiLibrary", () => ({
  useMeishiLibrary: () => ({
    defaultCard: null,
    reload: jest.fn(),
  }),
}));

jest.mock("@mobile/features/achievements/useAchievements", () => ({
  useAchievements: () => ({
    data: {
      achievements: [
        {
          id: "watch-1",
          kind: "watch_count",
          threshold: 1,
          earned: true,
          available: true,
          progress: { current: 10, target: 1 },
        },
        {
          id: "watch-10",
          kind: "watch_count",
          threshold: 10,
          earned: true,
          available: true,
          progress: { current: 10, target: 10 },
        },
        {
          id: "watch-100",
          kind: "watch_count",
          threshold: 100,
          earned: false,
          available: true,
          progress: { current: 10, target: 100 },
        },
      ],
    },
    refetch: jest.fn(),
  }),
}));

beforeEach(() => {
  mockParams = {};
  mockFriendRequestCount = 0;
  mockSetParams.mockClear();
  mockPush.mockClear();
  Object.defineProperty(Platform, "OS", { value: "ios" });
});

describe("MeishiTabScreen", () => {
  it("初期表示は自分の名刺セクション", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-card-preview")).toBeTruthy();
    expect(screen.queryByTestId("section-qr")).toBeNull();
    expect(screen.queryByTestId("section-friends")).toBeNull();
  });

  it("設定アイコンから設定画面を開く", async () => {
    await render(<MeishiTabRoute />);

    await fireEvent.press(screen.getByTestId("meishi-open-settings"));
    expect(mockPush).toHaveBeenCalledWith("/settings");
  });

  it("セグメント操作は URL の section を更新して QR へ切り替わる", async () => {
    const { rerender } = await render(<MeishiTabRoute />);

    await fireEvent.press(screen.getByTestId("meishi-tab-section-qr"));
    expect(mockSetParams).toHaveBeenCalledWith({ section: "qr" });
    await rerender(<MeishiTabRoute />);

    expect(screen.getByTestId("section-qr")).toBeTruthy();
  });

  it("?section=friends でフレンドセクションを開く", async () => {
    mockParams = { section: "friends" };
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("section-friends")).toBeTruthy();
  });

  it("実績件数と最新の達成実績を名刺の下に出す", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-achievements-summary")).toBeTruthy();
    expect(screen.getByText("実績 2 / 3・視聴 10 作品")).toBeTruthy();
  });

  it("透過ヘッダー分の上端余白を取る（iOS）", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-tab-screen")).toHaveStyle({
      paddingTop: 96,
    });
  });
});
