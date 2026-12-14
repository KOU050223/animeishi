import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import type { SharedWatchHistoryJson } from "@animeishi/shared";
import SharedWatchHistoryRoute from "@mobile/app/share/watch-history/[token]";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import { resetAuth } from "@mobile/test-utils/auth";

let mockParams: { token?: string } = {};

jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: any) => {
      const { Text } = require("react-native");
      return options?.title ? <Text>{options.title}</Text> : null;
    },
  },
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock("@mobile/components/anime-list/WorkThumbnail", () => ({
  WorkThumbnail: () => null,
}));

let mockResult: SharedWatchHistoryJson | Error;
const mockRequestedSorts: string[] = [];

jest.mock("@mobile/lib/queries/watchHistories", () => ({
  sharedWatchHistoryQueries: {
    query: (args: { token: string; sort: string }) => ({
      queryKey: ["shared-watch-history", args.token, args.sort],
      queryFn: async () => {
        mockRequestedSorts.push(args.sort);
        if (mockResult instanceof Error) throw mockResult;
        // 並び替えは API の責務なので、ここでは sort ごとに逆順を返すだけにする
        return args.sort === "added_asc"
          ? { ...mockResult, items: [...mockResult.items].reverse() }
          : mockResult;
      },
      retry: false,
    }),
  },
}));

function item(
  annictWorkId: number,
  title: string,
  state: SharedWatchHistoryJson["items"][number]["state"],
): SharedWatchHistoryJson["items"][number] {
  return {
    annictWorkId,
    title,
    seasonName: "2026-spring",
    seasonYear: 2026,
    state,
    updatedAt: "2026-04-11T00:00:00.000Z",
    hostedImageUrl: null,
  };
}

async function renderRoute() {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await render(
    <QueryClientProvider client={client}>
      <SharedWatchHistoryRoute />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  resetAuth();
  mockParams = { token: "tok-1" };
  mockRequestedSorts.length = 0;
  mockResult = {
    owner: { username: "other" },
    items: [item(1, "作品甲", "WATCHING"), item(2, "作品乙", "WATCHED")],
  };
});

describe("SharedWatchHistoryScreen", () => {
  it("サインインしていなくても共有された視聴履歴を出す", async () => {
    await renderRoute();

    expect(await screen.findByText("作品甲")).toBeTruthy();
    expect(screen.getByText("作品乙")).toBeTruthy();
    expect(screen.getByText("otherの視聴履歴")).toBeTruthy();
  });

  it("視聴状態で絞り込める", async () => {
    await renderRoute();
    await screen.findByText("作品甲");

    await fireEvent.press(
      screen.getByTestId("shared-watch-history-state-WATCHED"),
    );

    expect(screen.queryByText("作品甲")).toBeNull();
    expect(screen.getByText("作品乙")).toBeTruthy();
  });

  it("並び順を選ぶとその sort で取り直して並べ替える", async () => {
    await renderRoute();
    await screen.findByText("作品甲");
    expect(mockRequestedSorts).toEqual(["updated"]);

    await fireEvent.press(
      screen.getByTestId("shared-watch-history-sort-added_asc"),
    );

    expect(await screen.findByText("作品乙")).toBeTruthy();
    await waitFor(() => expect(mockRequestedSorts).toContain("added_asc"));
    await waitFor(() => {
      const titles = screen
        .getAllByText(/^作品/)
        .map((node) => node.props.children);
      expect(titles).toEqual(["作品乙", "作品甲"]);
    });
  });

  it("並び順のチップを Web と同じ 5 種類出す", async () => {
    await renderRoute();
    await screen.findByText("作品甲");

    for (const sort of [
      "updated",
      "added_desc",
      "added_asc",
      "year_desc",
      "year_asc",
    ]) {
      expect(
        screen.getByTestId(`shared-watch-history-sort-${sort}`),
      ).toBeTruthy();
    }
  });

  it("無効なトークンは「表示できません」を出す", async () => {
    mockResult = new Error("not found");
    await renderRoute();

    expect(
      await screen.findByTestId("shared-watch-history-not-found"),
    ).toBeTruthy();
  });
});
