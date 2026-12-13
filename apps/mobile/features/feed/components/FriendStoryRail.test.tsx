import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FriendStoryRail } from "@mobile/features/feed/components/FriendStoryRail";
import type { FriendWatchStory } from "@mobile/features/feed/useFriendWatchStories";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";

let mockStories: {
  data?: { friends: FriendWatchStory[] };
  isLoading: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

jest.mock("@mobile/features/feed/useFriendWatchStories", () => ({
  useFriendWatchStories: () => mockStories,
}));

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const ActualReact = require("react");
    ActualReact.useEffect(effect, [effect]);
  },
}));

const VIEWER_ID = "viewer";
const SEEN_STORAGE_KEY = `friend-watch-stories:seen:v1:${VIEWER_ID}`;

function storyItem(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    createdAt: new Date().toISOString(),
    work: {
      annictWorkId: id,
      title: `テストアニメ${id}`,
      titleEn: null,
      hostedImageUrl: null,
    },
    meta: { state: "WATCHED" },
    ...overrides,
  };
}

function friend(
  userId: string,
  itemIds: number[],
  overrides: Record<string, unknown> = {},
): FriendWatchStory {
  return {
    actor: { userId, username: `ユーザー${userId}`, profileImageUrl: null },
    items: itemIds.map((id) => storyItem(id)),
    ...overrides,
  };
}

function loadedStories(friends: FriendWatchStory[]) {
  return {
    data: { friends },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  } as typeof mockStories;
}

beforeEach(async () => {
  // ビューアを開くテストでは RN Animated が rAF を繰り返し予約する。
  // 実タイマーだと waitFor の待機中に act 外で進むため、fake timers にする。
  jest.useFakeTimers();
  resetAuth();
  loggedInUser({ userId: VIEWER_ID });
  mockStories = loadedStories([]);
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("FriendStoryRail", () => {
  it("ストーリー対象のフレンドがいなければ何も表示しない", async () => {
    await render(<FriendStoryRail />);
    expect(screen.queryByTestId("friend-story-rail")).toBeNull();
  });

  it("フレンドがいれば丸アイコンを並べる", async () => {
    mockStories = loadedStories([friend("u1", [1]), friend("u2", [2])]);
    await render(<FriendStoryRail />);
    expect(screen.getByTestId("friend-story-rail")).toBeTruthy();
    expect(screen.getByTestId("story-ring-unread-u1")).toBeTruthy();
    expect(screen.getByTestId("story-ring-unread-u2")).toBeTruthy();
  });

  it("最新活動まで既読済みのフレンドは既読リングで区別する", async () => {
    await AsyncStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify({ u2: 2 }));
    mockStories = loadedStories([friend("u1", [1]), friend("u2", [2])]);
    await render(<FriendStoryRail />);
    await waitFor(() => {
      expect(screen.getByTestId("story-ring-read-u2")).toBeTruthy();
    });
    expect(screen.getByTestId("story-ring-unread-u1")).toBeTruthy();
  });

  it("既読後に新しい活動があるフレンドは未読リングに戻る", async () => {
    await AsyncStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify({ u2: 1 }));
    mockStories = loadedStories([friend("u2", [1, 2])]);
    await render(<FriendStoryRail />);
    await waitFor(() => {
      expect(screen.getByTestId("story-ring-unread-u2")).toBeTruthy();
    });
  });

  it("アイコンをタップするとビューアが開き、そのフレンドが既読になる", async () => {
    mockStories = loadedStories([friend("u1", [1, 2])]);
    await render(<FriendStoryRail />);

    await fireEvent.press(screen.getByTestId("story-ring-unread-u1"));

    await waitFor(() => {
      expect(screen.getByTestId("friend-story-viewer")).toBeTruthy();
      expect(screen.getByTestId("story-ring-read-u1")).toBeTruthy();
    });
    const raw = await AsyncStorage.getItem(SEEN_STORAGE_KEY);
    expect(JSON.parse(raw ?? "{}")).toEqual({ u1: 2 });
  });

  it("別アカウントが既読にしたストーリーはこのアカウントでは未読のまま", async () => {
    await AsyncStorage.setItem(
      "friend-watch-stories:seen:v1:user_bob",
      JSON.stringify({ u1: 2 }),
    );
    mockStories = loadedStories([friend("u1", [2])]);
    await render(<FriendStoryRail />);

    expect(screen.getByTestId("story-ring-unread-u1")).toBeTruthy();
  });
});
