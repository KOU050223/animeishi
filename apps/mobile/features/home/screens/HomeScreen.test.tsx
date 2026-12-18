import React from "react";
import { Platform } from "react-native";
import { WorkDetailContext } from "@mobile/features/works/workDetailContext";
import { act, render, screen, fireEvent } from "@testing-library/react-native";
import HomeScreen from "@mobile/app/(tabs)/(home)/index";
import { featureFlags } from "@mobile/lib/featureFlags";

import {
  currentSeason,
  SEASONS,
} from "@mobile/components/anime-list/animeListUtils";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";
import type { SeasonWatchingProgressItem } from "@mobile/features/watch-history/useSeasonWatchingProgress";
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
    const ActualReact = require("react");
    const latest = ActualReact.useRef(effect);
    latest.current = effect;
    ActualReact.useEffect(() => {
      const run = () => latest.current();
      mockFocusListeners.add(run);
      run();
      return () => mockFocusListeners.delete(run);
    }, []);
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
  data: Record<string, unknown>[] | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: jest.Mock;
};
const mockUseWatchHistoryPages = jest.fn(
  (params?: { states?: readonly string[]; season?: string }) => {
    const all = mockWatchHistory.data ?? [];
    const filtered = all.filter((item) => {
      if (params?.states?.length && !params.states.includes(String(item.state)))
        return false;
      if (params?.season) {
        const seasonName =
          typeof item.seasonName === "string" ? item.seasonName : null;
        const normalized = seasonName?.replace(/-fall$/, "-autumn");
        if (normalized !== params.season) return false;
      }
      return true;
    });
    return {
      items: filtered,
      totalCount: filtered.length,
      allCount: all.length,
      hasData: mockWatchHistory.data !== undefined,
      isLoading: mockWatchHistory.isLoading,
      isError: mockWatchHistory.isError,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: jest.fn(),
      refetch: mockWatchHistory.refetch,
    };
  },
);
jest.mock("@mobile/features/watch-history/useWatchHistory", () => ({
  useWatchHistoryIndex: () => ({
    data: mockWatchHistory.data ? { items: mockWatchHistory.data } : undefined,
    isLoading: mockWatchHistory.isLoading,
    isError: mockWatchHistory.isError,
    refetch: mockWatchHistory.refetch,
  }),
  useWatchHistoryPages: (params?: {
    states?: readonly string[];
    season?: string;
  }) => mockUseWatchHistoryPages(params),
  WATCH_HISTORY_QUERY_KEY: ["watch-history"],
}));

let mockProgressMap: Map<number, SeasonWatchingProgressItem>;
jest.mock("@mobile/features/watch-history/useSeasonWatchingProgress", () => ({
  useSeasonWatchingProgress: () => ({
    byWorkId: mockProgressMap,
    refetch: jest.fn(),
  }),
  SEASON_WATCHING_PROGRESS_QUERY_KEY: ["watch-history-progress"],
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

const feedItem = (id: number, overrides: Record<string, unknown> = {}) => ({
  id,
  type: "watch_status" as const,
  createdAt: new Date(Date.now() - id * 60_000).toISOString(),
  actor: { userId: `u${id}`, username: `ユーザー${id}`, profileImageUrl: null },
  work: {
    annictWorkId: id,
    title: `作品${id}`,
    titleEn: null,
    hostedImageUrl: null,
  },
  meta: { state: "WATCHING" },
  ...overrides,
});

const loadedFeed = (
  items: unknown[] = [],
  nextCursor: number | null = null,
) => ({
  data: { pages: [{ items, nextCursor }] },
  isLoading: false,
  isError: false,
  refetch: jest.fn(),
  hasNextPage: nextCursor !== null,
  fetchNextPage: jest.fn(),
  isFetchingNextPage: false,
});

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
  mockProgressMap = new Map();
  mockFeed = loadedFeed();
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

  it("フレンドのストーリー・名刺の案内・今期視聴中・フレンドの動きをこの順で表示する", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    const scroll = screen.getByTestId("home-scroll");
    const ids = scroll
      .queryAll((node) =>
        [
          "friend-story-rail",
          "meishi-completion-card",
          "home-current-season",
          "activity-feed-section",
        ].includes(String(node.props?.testID)),
      )
      .map((node) => node.props.testID);
    expect(ids).toEqual([
      "friend-story-rail",
      "meishi-completion-card",
      "home-current-season",
      "activity-feed-section",
    ]);
  });

  it("ヘッダーボタン（名刺・QR・不具合報告）を出さない", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.queryByTestId("home-open-meishi-edit")).toBeNull();
    expect(screen.queryByTestId("home-open-qr")).toBeNull();
    expect(screen.queryByTestId("home-open-feedback")).toBeNull();
  });

  it("名刺の見出し・プレビュー・画像共有ボタンは出さない", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    expect(screen.queryByText("あなたの名刺")).toBeNull();
    expect(screen.queryByTestId("home-meishi-preview")).toBeNull();
    expect(screen.queryByTestId("home-share-meishi-image")).toBeNull();
  });

  it("今期視聴中の「すべて」からライブラリの視聴履歴へ遷移する", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home-current-season-show-all"));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/library?section=history");
  });

  it("フレンドの動きは新しい 5 件だけ表示し、「すべて」から全件画面へ遷移する", async () => {
    mockFeed = loadedFeed([
      feedItem(1),
      feedItem(2),
      feedItem(3),
      feedItem(4),
      feedItem(5),
      feedItem(6),
    ]);
    loggedInUser();
    await render(<HomeScreen />);

    expect(screen.getByTestId("activity-item-1")).toBeTruthy();
    expect(screen.getByTestId("activity-item-5")).toBeTruthy();
    expect(screen.queryByTestId("activity-item-6")).toBeNull();

    await fireEvent.press(screen.getByTestId("home-activity-show-all"));
    expect(mockPush).toHaveBeenCalledWith("/activity");
  });

  it("同じユーザーの連続したステータス変更を 1 行にまとめて表示する", async () => {
    const now = Date.now();
    mockFeed = loadedFeed([
      feedItem(1, {
        actor: { userId: "u1", username: "ゆき", profileImageUrl: null },
        createdAt: new Date(now).toISOString(),
        meta: { state: "WATCHING" },
      }),
      feedItem(2, {
        actor: { userId: "u1", username: "ゆき", profileImageUrl: null },
        createdAt: new Date(now - 10_000).toISOString(),
        meta: { state: "WATCHING" },
      }),
      feedItem(3, {
        actor: { userId: "u1", username: "ゆき", profileImageUrl: null },
        createdAt: new Date(now - 20_000).toISOString(),
        meta: { state: "WATCHING" },
      }),
    ]);
    loggedInUser();
    await render(<HomeScreen />);

    expect(screen.getByTestId("activity-group-1")).toBeTruthy();
    expect(screen.queryByTestId("activity-item-1")).toBeNull();
  });

  it("フィード末尾のリンクで機能一覧・更新情報を開く", async () => {
    loggedInUser();
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home-open-changelog"));
    expect(mockPush).toHaveBeenCalledWith("/changelog");
  });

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

  it("今期視聴中の作品に見た話数の進捗バーをポスター下端へ表示する", async () => {
    mockWatchHistory = {
      ...mockWatchHistory,
      data: [
        historyItem({ annictWorkId: 1, title: "12話アニメ" }),
        historyItem({ annictWorkId: 2, title: "劇場版" }),
      ],
    };
    mockProgressMap = new Map([
      [1, { annictWorkId: 1, watchedEpisodesCount: 6, episodesCount: 12 }],
      [2, { annictWorkId: 2, watchedEpisodesCount: 0, episodesCount: 0 }],
    ]);
    loggedInUser();
    await render(<HomeScreen />);

    const bar = screen.getByTestId("home-watching-progress-1");
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 12, now: 6 });
    expect(screen.getByTestId("home-watching-progress-fill-1")).toHaveStyle({
      width: "50%",
    });
    expect(screen.queryByTestId("home-watching-progress-2")).toBeNull();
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

  it("サインアウトはホームに出さない（設定画面に集約）", async () => {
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
