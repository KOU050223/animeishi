import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import {
  nextFavoriteAction,
  matchesFavoriteQuery,
  useAddFavorite,
  useRemoveFavorite,
  useFavoritesPages,
} from "@mobile/features/favorites/useFavorites";
import {
  favoriteQueries,
  type FavoriteIdsResponse,
  type FavoritePageResponse,
} from "@mobile/lib/queries/favorites";
import { useCommonPoints } from "@mobile/features/users/useCommonPoints";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { setMockClerkState } from "@mobile/__mocks__/@clerk/expo";

let mockFavoriteMatchCount = 0;
const mockFavoritePost = jest.fn();
const mockFavoriteDelete = jest.fn();
const mockFavoriteItemsGet = jest.fn();
const mockApiFetch = jest.fn((..._args: unknown[]) => jest.fn());
jest.mock("@mobile/lib/api", () => ({
  readOkJson: (res: { json(): Promise<unknown> }) => res.json(),
  apiClient: {
    me: {
      favorites: {
        items: {
          $get: (...args: unknown[]) => mockFavoriteItemsGet(...args),
        },
        ":annictWorkId": {
          $post: (...args: unknown[]) => mockFavoritePost(...args),
          $delete: (...args: unknown[]) => mockFavoriteDelete(...args),
        },
      },
    },
    users: {
      ":id": {
        common: {
          $get: async () => ({
            ok: true,
            json: async () => ({
              watchingTogether: [],
              watchedTogetherCount: 0,
              favoriteTogether: mockFavoriteMatchCount
                ? [
                    {
                      annictWorkId: 1,
                      title: "共通の推し",
                      hostedImageUrl: null,
                    },
                  ]
                : [],
              conversationStarters: [],
            }),
          }),
        },
      },
    },
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  clerkSessionToken: async () => "clerk_jwt",
}));
jest.mock("@mobile/features/annict", () => ({
  buildAnnictAuthHeader: async () => ({}),
}));

describe("matchesFavoriteQuery", () => {
  const favorite = {
    title: "Re:ゼロから始める異世界生活",
    titleKana: "リゼロカラハジメルイセカイセイカツ",
    titleEn: "Re:Zero − Starting Life in Another World",
  };

  it("title の部分一致でマッチする", () => {
    expect(matchesFavoriteQuery(favorite, "異世界")).toBe(true);
  });

  it("title に含まれる英字部分は大文字小文字を無視してマッチする", () => {
    expect(matchesFavoriteQuery(favorite, "re:ゼロ")).toBe(true);
  });

  it("titleEn の大文字小文字を無視してマッチする", () => {
    expect(matchesFavoriteQuery(favorite, "starting life")).toBe(true);
  });

  it("ひらがな入力でも titleKana(カタカナ) にマッチする", () => {
    expect(matchesFavoriteQuery(favorite, "りぜろ")).toBe(true);
  });

  it("どのフィールドにも一致しなければ false", () => {
    expect(matchesFavoriteQuery(favorite, "ワンピース")).toBe(false);
  });

  it("空文字クエリは true を返す", () => {
    expect(matchesFavoriteQuery(favorite, "")).toBe(true);
  });
});

describe("nextFavoriteAction", () => {
  it("未登録の animeId は add を返す", () => {
    const favoriteIds = new Set<number>([1, 2, 3]);
    expect(nextFavoriteAction(favoriteIds, 99)).toBe("add");
  });

  it("登録済みの animeId は remove を返す", () => {
    const favoriteIds = new Set<number>([1, 2, 3]);
    expect(nextFavoriteAction(favoriteIds, 2)).toBe("remove");
  });

  it("空の Set ではどの animeId も add を返す", () => {
    const favoriteIds = new Set<number>();
    expect(nextFavoriteAction(favoriteIds, 1)).toBe("add");
  });
});

describe("推しを変更した後の共通点", () => {
  let client: QueryClient;
  beforeEach(async () => {
    resetAuth();
    jest.clearAllMocks();
    loggedInUser({ userId: "user_me" });
    setMockClerkState({ getToken: async () => "test-token" });
    mockFavoriteMatchCount = 0;
    mockFavoritePost.mockImplementation(async () => {
      mockFavoriteMatchCount = 1;
      return { ok: true, json: async () => ({}) };
    });
    mockFavoriteDelete.mockImplementation(async () => {
      mockFavoriteMatchCount = 0;
      return { ok: true, headers: { get: () => "" } };
    });
    client = createTestQueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  it("推しの追加と解除後、開いているフレンドの共通点を再取得する", async () => {
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client }, children);
    const { result } = await renderHook(
      () => ({
        common: useCommonPoints("user_friend"),
        add: useAddFavorite(),
        remove: useRemoveFavorite(),
      }),
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current.common.data?.favoriteTogether).toHaveLength(0),
    );
    await act(async () => {
      await result.current.add.mutateAsync(1);
    });
    await waitFor(() =>
      expect(result.current.common.data?.favoriteTogether).toHaveLength(1),
    );
    await act(async () => {
      await result.current.remove.mutateAsync(1);
    });
    await waitFor(() =>
      expect(result.current.common.data?.favoriteTogether).toHaveLength(0),
    );
  });

  it("推し追加・解除時に軽量キャッシュと一覧ページキャッシュの両方を楽観更新し、失敗時はロールバックする", async () => {
    const idsKey = favoriteQueries.ids.key("user_me");
    const pagesKey = favoriteQueries.pages.key("user_me", {});
    client.setQueryData<FavoriteIdsResponse>(idsKey, {
      annictWorkIds: [1],
    });
    client.setQueryData<InfiniteData<FavoritePageResponse>>(pagesKey, {
      pageParams: [undefined],
      pages: [
        {
          items: [
            {
              id: 10,
              userId: "user_me",
              annictWorkId: 1,
              createdAt: "2026-01-01T00:00:00.000Z",
              title: "推し1",
              titleKana: null,
              titleEn: null,
              seasonName: null,
              seasonYear: null,
              imageUrl: null,
              resolvedImageUrl: null,
              imageSource: null,
              imageR2Key: null,
              watchersCount: null,
              hostedImageUrl: null,
            },
          ],
          nextCursor: null,
          totalCount: 1,
          allCount: 1,
        },
      ],
    });

    let rejectAdd: (err: unknown) => void = () => {};
    mockFavoritePost.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectAdd = reject;
        }),
    );
    let rejectRemove: (err: unknown) => void = () => {};
    mockFavoriteDelete.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectRemove = reject;
        }),
    );

    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client }, children);
    const { result } = await renderHook(
      () => ({
        add: useAddFavorite(),
        remove: useRemoveFavorite(),
      }),
      { wrapper },
    );

    await act(() => {
      result.current.add.mutate(2);
    });
    await waitFor(() =>
      expect(
        client.getQueryData<FavoriteIdsResponse>(idsKey)?.annictWorkIds,
      ).toEqual([2, 1]),
    );

    await act(async () => {
      rejectAdd(new Error("failed"));
    });
    await waitFor(() => expect(result.current.add.isError).toBe(true));
    expect(
      client.getQueryData<FavoriteIdsResponse>(idsKey)?.annictWorkIds,
    ).toEqual([1]);

    await act(() => {
      result.current.remove.mutate(1);
    });
    await waitFor(() => {
      expect(
        client.getQueryData<FavoriteIdsResponse>(idsKey)?.annictWorkIds,
      ).toEqual([]);
      expect(
        client.getQueryData<InfiniteData<FavoritePageResponse>>(pagesKey)
          ?.pages[0]?.items,
      ).toEqual([]);
    });

    await act(async () => {
      rejectRemove(new Error("failed"));
    });
    await waitFor(() => expect(result.current.remove.isError).toBe(true));
    expect(
      client.getQueryData<FavoriteIdsResponse>(idsKey)?.annictWorkIds,
    ).toEqual([1]);
    expect(
      client
        .getQueryData<InfiniteData<FavoritePageResponse>>(pagesKey)
        ?.pages[0]?.items.map((i) => i.annictWorkId),
    ).toEqual([1]);
  });

  it("useFavoritesPages: nextCursor で次ページを読み込んで結合する", async () => {
    mockFavoriteItemsGet
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [{ annictWorkId: 1, title: "推し1" }],
          nextCursor: "100_1",
          totalCount: 2,
          allCount: 2,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [{ annictWorkId: 2, title: "推し2" }],
          nextCursor: null,
          totalCount: 2,
          allCount: 2,
        }),
      });

    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client }, children);
    const { result } = await renderHook(
      () => useFavoritesPages({ sort: "addedAt", limit: 1 }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(result.current.items.map((i) => i.annictWorkId)).toEqual([1, 2]);
    expect(mockFavoriteItemsGet).toHaveBeenLastCalledWith(
      { query: { sort: "addedAt", limit: "1", cursor: "100_1" } },
      expect.any(Object),
    );
  });
});
