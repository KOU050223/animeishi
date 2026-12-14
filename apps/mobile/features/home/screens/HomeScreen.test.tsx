import React from "react";
import { Platform } from "react-native";
import { WorkDetailContext } from "@mobile/features/works/workDetailContext";
import {
  act,
  render,
  screen,
  fireEvent,
  within,
} from "@testing-library/react-native";
import HomeScreen from "@mobile/app/(tabs)/(home)/index";
import { featureFlags } from "@mobile/lib/featureFlags";

import {
  currentSeason,
  SEASONS,
} from "@mobile/components/anime-list/animeListUtils";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";

const mockFocusListeners = new Set<() => void>();
function mockRefocus() {
  for (const run of mockFocusListeners) run();
}

jest.mock("@mobile/lib/dialog", () => require("@mobile/lib/dialog/dialog.web"));

const mockInvalidateQueries = jest.fn();
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: mockInvalidateQueries,
    resetQueries: jest.fn(),
  }),
}));

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

const mockPush = jest.fn();
jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 96,
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  // 実機と同じく、マウント時に 1 回と、mockRefocus() で戻ってきたときに呼ぶ。
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require("react");
    const latest = React.useRef(effect);
    latest.current = effect;
    React.useEffect(() => {
      const run = () => latest.current();
      mockFocusListeners.add(run);
      run();
      return () => mockFocusListeners.delete(run);
    }, []);
  },
  Stack: {
    Screen: ({
      options,
    }: {
      options?: { headerRight?: () => React.ReactNode };
    }) => options?.headerRight?.() ?? null,
  },
}));

jest.mock("@mobile/features/feed/components/FriendStoryRail", () => ({
  FriendStoryRail: () => {
    const { Text } = require("react-native");
    return <Text testID="friend-story-rail">ストーリーリング</Text>;
  },
}));

jest.mock("@mobile/features/meishi/components/MeishiCompletionCard", () => ({
  MeishiCompletionCard: () => {
    const { View } = require("react-native");
    return <View testID="meishi-completion-card" />;
  },
}));

jest.mock("@mobile/features/season-best/components/SeasonBestHomeCard", () => ({
  SeasonBestHomeCard: () => null,
}));

jest.mock(
  "@mobile/features/annict/components/CurrentSeasonConnectCard",
  () => ({
    CurrentSeasonConnectCard: () => {
      const { Text } = require("react-native");
      return <Text>Annict連携</Text>;
    },
  }),
);

let mockAnnictConnection = { isConnected: true, isLoading: false };
jest.mock("@mobile/features/annict/useAnnictConnection", () => ({
  useAnnictConnection: () => mockAnnictConnection,
  buildAnnictAuthHeader: async () => ({}),
}));

let mockWatchHistory: {
  data: unknown[] | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: jest.Mock;
};
jest.mock("@mobile/features/watch-history/useWatchHistory", () => ({
  useWatchHistory: () => mockWatchHistory,
  WATCH_HISTORY_QUERY_KEY: ["watch-history"],
}));

let mockFeed: {
  data?: { pages: { items: unknown[]; nextCursor: number | null }[] };
  isLoading: boolean;
  isError: boolean;
  refetch: jest.Mock;
  hasNextPage: boolean;
  fetchNextPage: jest.Mock;
  isFetchingNextPage: boolean;
};
jest.mock("@mobile/features/feed/useActivityFeed", () => ({
  useActivityFeed: () => mockFeed,
  ACTIVITY_FEED_QUERY_KEY: ["activity-feed"],
}));

jest.mock("@mobile/features/friends/useFriends", () => ({
  useFriends: () => ({ data: [{ friendId: "f1" }], isLoading: false }),
}));

jest.mock("@mobile/features/feed/useFriendWatchStories", () => ({
  useFriendWatchStories: () => ({ data: undefined, refetch: jest.fn() }),
  FRIEND_WATCH_STORIES_QUERY_KEY: ["friend-watch-stories"],
}));

const { year, key } = currentSeason();
const CURRENT_SEASON = `${year}-${key}`;
const SEASON_LABEL = `${year}年${SEASONS[key]}`;

const historyItem = (
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  annictWorkId: 1,
  title: "今期アニメ",
  state: "WATCHING" satisfies WatchState,
  seasonName: CURRENT_SEASON,
  seasonYear: year,
  hostedImageUrl: null,
  watchersCount: 10,
  ...overrides,
});

const loadedFeed = {
  data: { pages: [{ items: [], nextCursor: null }] },
  isLoading: false,
  isError: false,
  refetch: jest.fn(),
  hasNextPage: false,
  fetchNextPage: jest.fn(),
  isFetchingNextPage: false,
};

beforeEach(async () => {
  jest.clearAllMocks();
  resetAuth();
  Object.defineProperty(Platform, "OS", { value: "ios" });
  mockAnnictConnection = { isConnected: true, isLoading: false };
  mockWatchHistory = {
    data: [],
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  };
  mockFeed = loadedFeed;
});

describe("HomeScreen", () => {
  it("キャッシュクリア後に Web で完了を通知する", async () => {
    const previous = featureFlags.debugPanel;
    const originalAlert = window.alert;
    const browserAlert = jest.fn();
    Object.defineProperty(featureFlags, "debugPanel", { value: true });
    window.alert = browserAlert;
    try {
      loggedInUser();
      await render(<HomeScreen />);
      await fireEvent.press(screen.getByLabelText("クエリキャッシュをクリア"));
      expect(browserAlert).toHaveBeenCalledWith(
        "キャッシュクリア完了\nキャッシュをクリアしました",
      );
    } finally {
      Object.defineProperty(featureFlags, "debugPanel", { value: previous });
      window.alert = originalAlert;
    }
  });

  it("今期視聴中とフレンドの動きが主役として表示される", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.getByTestId("friend-story-rail")).toBeTruthy();
    expect(screen.getByText("今期視聴中")).toBeTruthy();
    expect(screen.getByText("フレンドの動き")).toBeTruthy();
    expect(screen.getByTestId("activity-feed-section")).toBeTruthy();
  });

  it("名刺完成度カードをヘッダーに含める（未完成かの分岐はカード側）", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.getByTestId("meishi-completion-card")).toBeTruthy();
  });

  it("名刺の見出し・プレビュー・画像共有ボタンは出さない", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.queryByText("あなたの名刺")).toBeNull();
    expect(screen.queryByTestId("home-meishi-preview")).toBeNull();
    expect(screen.queryByTestId("home-share-meishi-image")).toBeNull();
  });

  it.each([
    ["home-open-meishi-edit", "名刺を作る"],
    ["home-open-qr", "QR 交換"],
    ["home-open-feedback", "不具合報告"],
  ])(
    "ヘッダーアイコン（%s）に行き先が分かるラベルを併記する",
    async (testID, label) => {
      loggedInUser();
      await render(<HomeScreen />);
      expect(within(screen.getByTestId(testID)).getByText(label)).toBeTruthy();
    },
  );

  it("ヘッダーの名刺アイコンで名刺エディタへ遷移する", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home-open-meishi-edit"));
    expect(mockPush).toHaveBeenCalledWith("/meishi/edit");
  });

  it("ヘッダーの QR アイコンで QR 画面へ遷移する", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home-open-qr"));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/social?section=qr");
  });

  it("ヘッダーの吹き出しアイコンで不具合報告・ご意見フォームを開く", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home-open-feedback"));
    expect(mockPush).toHaveBeenCalledWith("/feedback");
  });

  it("フィード末尾のリンクで機能一覧・更新情報を開く", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home-open-changelog"));
    expect(mockPush).toHaveBeenCalledWith("/changelog");
  });

  // Web ではアイコンフォントの読み込みに失敗した環境で @expo/vector-icons が
  // 空の <Text> を描画し、ボタンが DOM に残ったまま不可視になる（issue #519）。
  it.each(["home-open-meishi-edit", "home-open-qr", "home-open-feedback"])(
    "ヘッダーアイコン（%s）は SVG で描画される",
    async (testID) => {
      loggedInUser();
      await render(<HomeScreen />);
      const button = screen.getByTestId(testID);
      const types = button.children.map((child) =>
        typeof child === "object" ? child.type : child,
      );
      expect(types).toContain("RNSVGSvgView");
    },
  );

  it("今期視聴中の作品をタップすると詳細シートを開く", async () => {
    const openWork = jest.fn();
    mockWatchHistory = {
      ...mockWatchHistory,
      data: [historyItem({ title: "テスト アニメ" })],
    };
    loggedInUser();
    await render(
      <WorkDetailContext.Provider value={openWork}>
        <HomeScreen />
      </WorkDetailContext.Provider>,
    );
    await fireEvent.press(screen.getByTestId("home-watching-work-1"));
    expect(openWork).toHaveBeenCalledWith(
      expect.objectContaining({ annictWorkId: 1, title: "テスト アニメ" }),
    );
  });

  it("今期以外・視聴中でない作品はレールに出さない", async () => {
    mockWatchHistory = {
      ...mockWatchHistory,
      data: [
        historyItem({ annictWorkId: 1 }),
        historyItem({ annictWorkId: 2, seasonName: "2020-winter" }),
        historyItem({ annictWorkId: 3, state: "WATCHED" }),
      ],
    };
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.getByTestId("home-watching-work-1")).toBeTruthy();
    expect(screen.queryByTestId("home-watching-work-2")).toBeNull();
    expect(screen.queryByTestId("home-watching-work-3")).toBeNull();
  });

  it("Annict 未連携なら今期視聴中の枠に連携カードを出す", async () => {
    mockAnnictConnection = { isConnected: false, isLoading: false };
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.getByText("Annict連携")).toBeTruthy();
    expect(screen.queryByTestId("home-current-season-rail")).toBeNull();
  });

  it("Annict 連携状態の読み込み中は連携カードを出さない", async () => {
    mockAnnictConnection = { isConnected: false, isLoading: true };
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.queryByText("Annict連携")).toBeNull();
  });

  it("今期視聴中は対象範囲（シーズン名）を明記する", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(
      screen.getByText(`${SEASON_LABEL}アニメのうち「視聴中」`),
    ).toBeTruthy();
  });

  it("連携済みで今期視聴中が空なら、対象範囲とライブラリへの導線を出す", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(
      screen.getByText(`${SEASON_LABEL}アニメで「視聴中」の作品はありません`),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "過去のシーズンを含むすべての「視聴中」作品はライブラリの視聴履歴で確認できます",
      ),
    ).toBeTruthy();
    await fireEvent.press(
      screen.getByTestId("home-current-season-library-link"),
    );
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/library?section=history");
  });

  it("ホームへ戻ると活動フィードを再取得する", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    await act(() => mockRefocus());
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["activity-feed"],
    });
  });

  it("サインアウトはホームに出さない（プロフィールの設定群に集約）", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.queryByTestId("sign-out-button")).toBeNull();
  });

  it("透過ヘッダー分の上端余白を取る（iOS）", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.getByTestId("home-screen")).toHaveStyle({
      paddingTop: 96,
    });
  });

  it("不透明ヘッダーの Android では上端余白を取らない", async () => {
    Object.defineProperty(Platform, "OS", { value: "android" });
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.getByTestId("home-screen")).toHaveStyle({
      paddingTop: 0,
    });
  });
});
