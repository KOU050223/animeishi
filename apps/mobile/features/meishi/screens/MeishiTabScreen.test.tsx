import React from "react";
import { Platform } from "react-native";
import {
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native";
import MeishiTabRoute from "@mobile/app/(tabs)/card/index";

const mockPush = jest.fn();
const mockRefetchFriends = jest.fn();
let mockRequestCount = 0;
let mockFriendsState: {
  data:
    | {
        friendId: string;
        createdAt: string;
        source: string;
        username: string;
        bio: string | null;
        favoriteQuote: string | null;
        profileImageUrl: string | null;
        meishiSnapshotUrl: string | null;
      }[]
    | undefined;
  isLoading: boolean;
  isError: boolean;
} = {
  data: [
    {
      friendId: "friend_1",
      createdAt: "2026-11-10T09:00:00.000Z",
      source: "qr",
      username: "友達A",
      bio: null,
      favoriteQuote: null,
      profileImageUrl: null,
      meishiSnapshotUrl: null,
    },
  ],
  isLoading: false,
  isError: false,
};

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
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void) => {
    const ActualReact = require("react");
    ActualReact.useEffect(effect, [effect]);
  },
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
      basicVisibility: "public",
      meishiVisibility: "public",
      achievementsVisibility: "public",
      watchHistoryVisibility: "friends",
      oshiVisibility: "private",
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));

jest.mock("@mobile/features/mypage/useMyPage", () => ({
  useMyPage: () => ({
    data: {
      id: "user_1",
      username: "テストユーザー",
      bio: "よろしく",
      favoriteQuote: null,
      genres: [],
      socialLinks: [],
      sections: {
        meishi: "visible",
        achievements: "visible",
        watchHistory: "visible",
        oshi: "visible",
      },
      watchSummary: {
        watchedCount: 12,
        watchingCount: 3,
        wannaWatchCount: 0,
        syncedAt: null,
      },
      favorites: { count: 2, titles: ["作品A", "作品B"] },
      achievements: [],
    },
    refetch: jest.fn(),
  }),
}));

jest.mock("@mobile/features/meishi/useMeishiLibrary", () => ({
  useMeishiLibrary: () => ({
    cards: [{ id: "card_1" }, { id: "card_2" }, { id: "card_3" }],
    defaultCard: null,
    reload: jest.fn(),
  }),
}));

jest.mock("@mobile/features/friends/useFriends", () => ({
  useFriends: () => ({
    ...mockFriendsState,
    refetch: mockRefetchFriends,
  }),
}));

jest.mock("@mobile/features/friend-requests/useFriendRequests", () => ({
  useFriendRequests: () => ({
    data: {
      received: Array.from({ length: mockRequestCount }, (_, index) => ({
        id: index + 1,
      })),
      sent: [],
    },
    refetch: jest.fn(),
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
  mockRequestCount = 0;
  mockPush.mockClear();
  mockRefetchFriends.mockClear();
  mockFriendsState = {
    data: [
      {
        friendId: "friend_1",
        createdAt: "2026-11-10T09:00:00.000Z",
        source: "qr",
        username: "友達A",
        bio: null,
        favoriteQuote: null,
        profileImageUrl: null,
        meishiSnapshotUrl: null,
      },
    ],
    isLoading: false,
    isError: false,
  };
  Object.defineProperty(Platform, "OS", { value: "ios" });
});

describe("MeishiTabScreen", () => {
  it("他人のページと同じセクションを、自分の公開範囲つきで出す", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("profile-section-basic")).toBeTruthy();
    expect(screen.getByText("よろしく")).toBeTruthy();
    expect(
      within(screen.getByTestId("profile-section-watch-history")).getByText(
        "交換した相手だけ",
      ),
    ).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    expect(
      within(screen.getByTestId("profile-section-oshi")).getByText(
        "自分だけに表示",
      ),
    ).toBeTruthy();
    expect(screen.getByText("作品A")).toBeTruthy();
  });

  it("基本情報の編集からプロフィール編集を開く", async () => {
    await render(<MeishiTabRoute />);

    await fireEvent.press(screen.getByTestId("mypage-edit-basic-button"));
    expect(mockPush).toHaveBeenCalledWith("/profile-edit");
  });

  it("名刺・QR導線・編集リンク・実績・フレンドを1画面に出す", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-card-preview")).toBeTruthy();
    expect(screen.getByTestId("meishi-show-qr-button")).toBeTruthy();
    expect(screen.getByTestId("meishi-scan-qr-button")).toBeTruthy();
    expect(screen.getByText("名刺一覧（3 枚）")).toBeTruthy();
    expect(screen.getByTestId("meishi-achievements-summary")).toBeTruthy();
    expect(screen.getByTestId("meishi-friends-preview")).toBeTruthy();
    expect(screen.queryByTestId("meishi-tab-section-qr")).toBeNull();
  });

  it("設定アイコンから設定画面を開く", async () => {
    await render(<MeishiTabRoute />);

    await fireEvent.press(screen.getByTestId("meishi-open-settings"));
    expect(mockPush).toHaveBeenCalledWith("/settings");
  });

  it("QR を見せる・読み取るボタンから QR 交換画面を開く", async () => {
    await render(<MeishiTabRoute />);

    await fireEvent.press(screen.getByTestId("meishi-show-qr-button"));
    expect(mockPush).toHaveBeenCalledWith("/qr-exchange?mode=generate");

    await fireEvent.press(screen.getByTestId("meishi-scan-qr-button"));
    expect(mockPush).toHaveBeenCalledWith("/qr-exchange?mode=scan");
  });

  it("フレンド見出し・申請ピル・すべて導線を出す", async () => {
    mockRequestCount = 2;
    await render(<MeishiTabRoute />);

    expect(screen.getByText("フレンド 1 人")).toBeTruthy();
    expect(screen.getByText("申請 2")).toBeTruthy();
    expect(screen.getByText("友達A")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("meishi-friend-request-pill"));
    expect(mockPush).toHaveBeenCalledWith("/friends?requests=open");

    await fireEvent.press(screen.getByTestId("meishi-friends-show-all"));
    expect(mockPush).toHaveBeenCalledWith("/friends");
  });

  it("実績件数・最近の達成実績・エンブレムを出す", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-achievement-emblems")).toBeTruthy();
    expect(screen.getByText("実績 2 / 3")).toBeTruthy();
    expect(screen.getByText("最近：視聴 10 作品")).toBeTruthy();
  });

  it("フレンド一覧の取得失敗時は 0 人として扱わず再試行を出す", async () => {
    mockFriendsState = { data: undefined, isLoading: false, isError: true };
    await render(<MeishiTabRoute />);

    expect(screen.queryByText("フレンド 0 人")).toBeNull();
    expect(screen.getByText("フレンド一覧の取得に失敗しました")).toBeTruthy();
    mockRefetchFriends.mockClear();
    await fireEvent.press(screen.getByTestId("meishi-friends-retry-button"));
    expect(mockRefetchFriends).toHaveBeenCalledTimes(1);
  });

  it("透過ヘッダー分の上端余白を取る（iOS）", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-tab-screen")).toHaveStyle({
      paddingTop: 96,
    });
  });
});
