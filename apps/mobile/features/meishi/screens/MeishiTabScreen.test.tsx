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
  mockPush.mockClear();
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

  it("名刺・編集リンク・実績を出し、交換とフレンドは名刺帳に任せる", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-card-preview")).toBeTruthy();
    expect(screen.getByText("名刺一覧（3 枚）")).toBeTruthy();
    expect(screen.getByTestId("meishi-achievements-summary")).toBeTruthy();
    expect(screen.queryByText("QR を見せる")).toBeNull();
    expect(screen.queryByTestId("meishi-friends-preview")).toBeNull();
  });

  it("設定アイコンから設定画面を開く", async () => {
    await render(<MeishiTabRoute />);

    await fireEvent.press(screen.getByTestId("meishi-open-settings"));
    expect(mockPush).toHaveBeenCalledWith("/settings");
  });

  it("実績件数・最近の達成実績・エンブレムを出す", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-achievement-emblems")).toBeTruthy();
    expect(screen.getByText("実績 2 / 3")).toBeTruthy();
    expect(screen.getByText("最近：視聴 10 作品")).toBeTruthy();
  });

  it("透過ヘッダー分の上端余白を取る（iOS）", async () => {
    await render(<MeishiTabRoute />);

    expect(screen.getByTestId("meishi-tab-screen")).toHaveStyle({
      paddingTop: 96,
    });
  });
});
