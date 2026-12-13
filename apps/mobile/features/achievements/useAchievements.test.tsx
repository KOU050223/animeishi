import React from "react";
import { cleanup, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import type { QueryClient } from "@tanstack/react-query";
import {
  ACHIEVEMENTS_QUERY_KEY,
  achievementsQueryKey,
  currentAchievementSeason,
  useAchievements,
} from "@mobile/features/achievements/useAchievements";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { setMockClerkState } from "@mobile/__mocks__/@clerk/expo";

const mockGet = jest.fn();
const mockApiFetch = jest.fn((..._args: unknown[]) => jest.fn());
jest.mock("@mobile/lib/api", () => ({
  readOkJson: (res: { json(): Promise<unknown> }) => res.json(),
  apiClient: {
    me: {
      achievements: {
        $get: (...args: unknown[]) => mockGet(...args),
      },
    },
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

jest.mock("@mobile/features/annict", () => ({
  buildAnnictAuthHeader: async () => ({}),
}));

describe("currentAchievementSeason", () => {
  it("JST 基準の <year>-<season> を返し、API の今期判定と揃う", () => {
    expect(currentAchievementSeason(new Date("2026-03-31T16:00:00Z"))).toBe(
      "2026-spring",
    );
    expect(currentAchievementSeason(new Date("2026-03-31T14:59:00Z"))).toBe(
      "2026-winter",
    );
  });
});

describe("achievementsQueryKey", () => {
  it("ユーザー ID とシーズンを含み、prefix 無効化が効く形になる", () => {
    const key = achievementsQueryKey("u1", "2026-winter");
    expect(key).toEqual(["achievements", "u1", "2026-winter"]);
    expect(key.slice(0, ACHIEVEMENTS_QUERY_KEY.length)).toEqual([
      ...ACHIEVEMENTS_QUERY_KEY,
    ]);
  });
});

describe("useAchievements", () => {
  const userId = "user_ach";

  function createWrapper(client: QueryClient) {
    return function wrapper({ children }: { children: React.ReactNode }) {
      return (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
    };
  }

  let client: QueryClient;
  beforeEach(async () => {
    resetAuth();
    jest.clearAllMocks();
    loggedInUser({ userId });
    setMockClerkState({ getToken: async () => "test-token" });
    mockGet.mockResolvedValue({
      ok: true,
      json: async () => ({
        achievements: [],
        season: currentAchievementSeason(),
        stats: {
          watchedCount: 0,
          currentStreakWeeks: 0,
          bestStreakWeeks: 0,
        },
      }),
    });
    client = createTestQueryClient();
    await cleanup();
  });

  it("クエリキーに現在シーズンを含めて取得する", async () => {
    const { result } = await renderHook(() => useAchievements(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = client
      .getQueryCache()
      .getAll()
      .map((q) => q.queryKey);
    expect(keys).toEqual([
      ["achievements", userId, currentAchievementSeason()],
    ]);
  });
});
