import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
  QueryClientProvider,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import {
  WATCH_STATUS_LABELS,
  useDeleteWatchHistory,
  useUpsertWatchHistory,
  useWatchHistoryIndex,
  useWatchHistoryPages,
} from "@mobile/features/watch-history/useWatchHistory";
import {
  watchHistoryQueries,
  type WatchHistoryIndexResponse,
  type WatchHistoryPageResponse,
} from "@mobile/lib/queries/watchHistories";
import {
  WORK_DETAIL_QUERY_KEY,
  useWorkDetail,
} from "@mobile/features/works/useWorkDetail";
import {
  COMMON_POINTS_QUERY_KEY,
  useCommonPoints,
} from "@mobile/features/users/useCommonPoints";
import { ApiRequestError } from "@mobile/lib/apiError";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { setMockClerkState } from "@mobile/__mocks__/@clerk/expo";

const mockPut = jest.fn();
const mockDelete = jest.fn();
const mockGetHistoriesIndex = jest.fn();
const mockGetHistoriesItems = jest.fn();
const mockGetWork = jest.fn();
const mockGetCommon = jest.fn();
const mockApiFetch = jest.fn((..._args: unknown[]) => jest.fn());
jest.mock("@mobile/lib/api", () => ({
  readOkJson: (res: { json(): Promise<unknown> }) => res.json(),
  apiClient: {
    me: {
      "watch-histories": {
        states: {
          $get: (...args: unknown[]) => mockGetHistoriesIndex(...args),
        },
        items: {
          $get: (...args: unknown[]) => mockGetHistoriesItems(...args),
        },
        ":annictWorkId": {
          $put: (...args: unknown[]) => mockPut(...args),
          $delete: (...args: unknown[]) => mockDelete(...args),
        },
      },
    },
    works: {
      ":annictWorkId": {
        $get: (...args: unknown[]) => mockGetWork(...args),
      },
    },
    users: {
      ":id": {
        common: { $get: (...args: unknown[]) => mockGetCommon(...args) },
      },
    },
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  clerkSessionToken: async () => "clerk_jwt",
}));

jest.mock("@mobile/features/annict", () => ({
  buildAnnictAuthHeader: async () => ({}),
  useAnnictConnection: () => ({ isConnected: true, isLoading: false }),
  useWorkCatalogAccess: () => ({
    canBrowseWorks: true,
    isConnected: true,
    isLoading: false,
  }),
}));

describe("WATCH_STATUS_LABELS", () => {
  it("全ステータスに日本語ラベルが定義されている", async () => {
    expect(WATCH_STATUS_LABELS.WATCHING).toBe("視聴中");
    expect(WATCH_STATUS_LABELS.WATCHED).toBe("視聴済");
    expect(WATCH_STATUS_LABELS.ON_HOLD).toBe("一時停止");
    expect(WATCH_STATUS_LABELS.STOP_WATCHING).toBe("断念");
    expect(WATCH_STATUS_LABELS.WANNA_WATCH).toBe("視聴予定");
  });
});

describe("useUpsertWatchHistory の楽観的更新", () => {
  const userId = "user_test";
  const queryKey = watchHistoryQueries.index.key(userId);
  const pagesKey = watchHistoryQueries.pages.key(userId, {});

  const seedHistory = (): WatchHistoryIndexResponse => ({
    items: [
      { annictWorkId: 1, state: "WATCHING" },
      { annictWorkId: 2, state: "ON_HOLD" },
    ],
  });

  const seedPages = (): InfiniteData<WatchHistoryPageResponse> => ({
    pageParams: [undefined],
    pages: [
      {
        items: [
          {
            id: 1,
            userId,
            annictWorkId: 1,
            state: "WATCHING",
            updatedAt: "2026-01-01T00:00:00.000Z",
            title: "作品A",
            titleKana: null,
            titleEn: null,
            seasonName: null,
            seasonYear: null,
            imageUrl: null,
            resolvedImageUrl: null,
            imageSource: null,
            imageR2Key: null,
            watchersCount: null,
            genres: null,
            hostedImageUrl: null,
          },
          {
            id: 2,
            userId,
            annictWorkId: 2,
            state: "ON_HOLD",
            updatedAt: "2026-01-01T00:00:00.000Z",
            title: "作品B",
            titleKana: null,
            titleEn: null,
            seasonName: null,
            seasonYear: null,
            imageUrl: null,
            resolvedImageUrl: null,
            imageSource: null,
            imageR2Key: null,
            watchersCount: null,
            genres: null,
            hostedImageUrl: null,
          },
        ],
        nextCursor: null,
        totalCount: 2,
        allCount: 2,
      },
    ],
  });

  function createWrapper(client: QueryClient) {
    return function wrapper({ children }: { children: React.ReactNode }) {
      return (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
    };
  }

  function getStates(client: QueryClient) {
    return client.getQueryData<WatchHistoryIndexResponse>(queryKey)?.items;
  }

  function getPageItems(client: QueryClient) {
    return client
      .getQueryData<InfiniteData<WatchHistoryPageResponse>>(pagesKey)
      ?.pages.flatMap((p) => p.items);
  }

  let client: QueryClient;
  beforeEach(async () => {
    resetAuth();
    jest.clearAllMocks();
    loggedInUser({ userId });
    setMockClerkState({ getToken: async () => "test-token" });
    client = createTestQueryClient();
  });

  it("作品 ID を含む mutationKey を付ける", async () => {
    mockPut.mockResolvedValue({ ok: true, json: async () => ({}) });
    mockDelete.mockResolvedValue({ ok: true, headers: { get: () => "" } });

    const { result } = await renderHook(
      () => ({
        upsert: useUpsertWatchHistory(1),
        remove: useDeleteWatchHistory(1),
      }),
      { wrapper: createWrapper(client) },
    );

    await act(() => {
      result.current.upsert.mutate({
        annictWorkId: 1,
        data: { state: "WATCHED" },
      });
      result.current.remove.mutate(1);
    });

    const keys = client
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.options.mutationKey);
    expect(keys).toContainEqual([
      "watch-history",
      "write",
      userId,
      1,
      "upsert",
    ]);
    expect(keys).toContainEqual([
      "watch-history",
      "write",
      userId,
      1,
      "delete",
    ]);
  });

  it("upsert が成功すると完了時刻を mutation context に記録する", async () => {
    client.setQueryData(queryKey, seedHistory());
    mockPut.mockResolvedValue({
      ok: true,
      json: async () => ({ annictWorkId: 1, state: "WATCHED" }),
    });

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({
        annictWorkId: 1,
        data: { state: "WATCHED" },
      });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [mutation] = client.getMutationCache().getAll();
    const context = mutation?.state.context as
      | { completedAt?: number }
      | undefined;
    expect(context?.completedAt).toBeGreaterThan(0);
  });

  it("API 応答を待たずキャッシュのステータスを先に書き換える", async () => {
    client.setQueryData(queryKey, seedHistory());
    let resolvePut: (v: unknown) => void = () => {};
    mockPut.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePut = resolve;
        }),
    );

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({
        annictWorkId: 1,
        data: { state: "WATCHED" },
      });
    });

    await waitFor(() => expect(getStates(client)?.[0]?.state).toBe("WATCHED"));
    expect(getStates(client)?.[1]?.state).toBe("ON_HOLD");

    await act(async () => {
      resolvePut({ ok: true, json: async () => ({}) });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
  });

  it("更新が失敗したら楽観値をロールバックする", async () => {
    client.setQueryData(queryKey, seedHistory());
    mockPut.mockRejectedValue(
      new ApiRequestError(500, "視聴履歴の更新に失敗しました"),
    );

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({
        annictWorkId: 1,
        data: { state: "WATCHED" },
      });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getStates(client)?.[0]?.state).toBe("WATCHING");
    expect(getStates(client)?.[1]?.state).toBe("ON_HOLD");
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
  });

  it("別作品への連続編集中に片方が失敗しても、もう片方の楽観表示を巻き戻さない", async () => {
    client.setQueryData(queryKey, seedHistory());
    const resolvers: Array<{
      resolve: (v: unknown) => void;
      reject: (e: unknown) => void;
    }> = [];
    mockPut.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          resolvers.push({ resolve, reject });
        }),
    );

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({ annictWorkId: 1, data: { state: "WATCHED" } });
      result.current.mutate({ annictWorkId: 2, data: { state: "WATCHED" } });
    });
    await waitFor(() => {
      expect(getStates(client)?.[0]?.state).toBe("WATCHED");
      expect(getStates(client)?.[1]?.state).toBe("WATCHED");
    });

    await act(async () => {
      resolvers[0]?.reject(
        new ApiRequestError(500, "視聴履歴の更新に失敗しました"),
      );
    });
    await waitFor(() => expect(getStates(client)?.[0]?.state).toBe("WATCHING"));
    expect(getStates(client)?.[1]?.state).toBe("WATCHED");

    await waitFor(() => expect(resolvers).toHaveLength(2));
    await act(async () => {
      resolvers[1]?.resolve({ ok: true, json: async () => ({}) });
    });
  });

  it("同じ作品に後続の更新が乗っている場合はロールバックしない", async () => {
    client.setQueryData(queryKey, seedHistory());
    const resolvers: Array<{
      resolve: (v: unknown) => void;
      reject: (e: unknown) => void;
    }> = [];
    mockPut.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          resolvers.push({ resolve, reject });
        }),
    );

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({ annictWorkId: 1, data: { state: "WATCHED" } });
      result.current.mutate({ annictWorkId: 1, data: { state: "ON_HOLD" } });
    });
    await waitFor(() => expect(getStates(client)?.[0]?.state).toBe("ON_HOLD"));

    await act(async () => {
      resolvers[0]?.reject(
        new ApiRequestError(500, "視聴履歴の更新に失敗しました"),
      );
    });
    expect(getStates(client)?.[0]?.state).toBe("ON_HOLD");

    await waitFor(() => expect(resolvers).toHaveLength(2));
    await act(async () => {
      resolvers[1]?.resolve({ ok: true, json: async () => ({}) });
    });
  });

  it("連続した更新はスコープにより直列で実行される", async () => {
    client.setQueryData(queryKey, seedHistory());
    const resolvers: Array<{
      resolve: (v: unknown) => void;
      reject: (e: unknown) => void;
    }> = [];
    mockPut.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          resolvers.push({ resolve, reject });
        }),
    );

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({ annictWorkId: 1, data: { state: "WATCHED" } });
      result.current.mutate({ annictWorkId: 1, data: { state: "ON_HOLD" } });
    });

    await waitFor(() => expect(resolvers).toHaveLength(1));

    await act(async () => {
      resolvers[0]?.resolve({ ok: true, json: async () => ({}) });
    });
    await waitFor(() => expect(resolvers).toHaveLength(2));
  });

  it("他の更新が残っている間は再取得を保留する", async () => {
    client.setQueryData(queryKey, seedHistory());
    const resolvers: Array<{
      resolve: (v: unknown) => void;
      reject: (e: unknown) => void;
    }> = [];
    mockPut.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          resolvers.push({ resolve, reject });
        }),
    );

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({ annictWorkId: 1, data: { state: "WATCHED" } });
      result.current.mutate({ annictWorkId: 2, data: { state: "WATCHED" } });
    });
    await waitFor(() => expect(resolvers).toHaveLength(1));

    await act(async () => {
      resolvers[0]?.resolve({ ok: true, json: async () => ({}) });
    });
    await waitFor(() => expect(resolvers).toHaveLength(2));
    expect(client.getQueryState(queryKey)?.isInvalidated ?? false).toBe(false);

    await act(async () => {
      resolvers[1]?.resolve({ ok: true, json: async () => ({}) });
    });
    await waitFor(() =>
      expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true),
    );
  });

  it("失敗応答の code を ApiRequestError に載せる", async () => {
    client.setQueryData(queryKey, seedHistory());
    mockPut.mockRejectedValue(
      new ApiRequestError(
        401,
        "視聴履歴の更新に失敗しました",
        "annict_token_required",
      ),
    );

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({
        annictWorkId: 1,
        data: { state: "WATCHED" },
      });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiRequestError);
    expect((result.current.error as ApiRequestError).code).toBe(
      "annict_token_required",
    );
  });

  it("キャッシュに無い作品は保存成功時の応答から行を追加する", async () => {
    client.setQueryData(queryKey, seedHistory());
    const saved = {
      id: 3,
      userId,
      annictWorkId: 999,
      state: "WATCHED",
      updatedAt: "2026-12-16T00:00:00.000Z",
      title: "作品C",
      titleKana: null,
      titleEn: null,
      seasonName: null,
      seasonYear: null,
      imageUrl: null,
      resolvedImageUrl: null,
      imageSource: null,
      imageR2Key: null,
      watchersCount: null,
      genres: null,
      hostedImageUrl: null,
    };
    mockPut.mockResolvedValue({ ok: true, json: async () => saved });

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({
        annictWorkId: 999,
        data: { state: "WATCHED" },
      });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getStates(client)?.map((item) => item.annictWorkId)).toEqual([
      999, 1, 2,
    ]);
    expect(getStates(client)?.[0]).toEqual({
      annictWorkId: 999,
      state: "WATCHED",
    });
  });

  it("軽量キャッシュと一覧ページキャッシュの両方を楽観更新し、失敗時は両方ロールバックする", async () => {
    client.setQueryData(queryKey, seedHistory());
    client.setQueryData(pagesKey, seedPages());
    let rejectPut: (err: unknown) => void = () => {};
    mockPut.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectPut = reject;
        }),
    );

    const { result } = await renderHook(() => useUpsertWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate({ annictWorkId: 1, data: { state: "WATCHED" } });
    });

    await waitFor(() => {
      expect(getStates(client)?.[0]?.state).toBe("WATCHED");
      expect(getPageItems(client)?.[0]?.state).toBe("WATCHED");
    });

    await act(async () => {
      rejectPut(new ApiRequestError(500, "視聴履歴の更新に失敗しました"));
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(getStates(client)?.[0]?.state).toBe("WATCHING");
    expect(getPageItems(client)?.[0]?.state).toBe("WATCHING");
    expect(client.getQueryState(pagesKey)?.isInvalidated).toBe(true);
  });
});

describe("useWatchHistoryPages のカーソルページング", () => {
  const userId = "user_test";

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
    client = createTestQueryClient();
  });

  it("nextCursor を使って次ページを読み込み、結果を結合する", async () => {
    mockGetHistoriesItems
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [{ annictWorkId: 1, title: "作品1", state: "WATCHED" }],
          nextCursor: "100_1",
          totalCount: 2,
          allCount: 2,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [{ annictWorkId: 2, title: "作品2", state: "WATCHING" }],
          nextCursor: null,
          totalCount: 2,
          allCount: 2,
        }),
      });

    const { result } = await renderHook(
      () => useWatchHistoryPages({ sort: "updatedAt", limit: 1 }),
      { wrapper: createWrapper(client) },
    );

    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(result.current.items.map((i) => i.annictWorkId)).toEqual([1, 2]);
    expect(result.current.hasNextPage).toBe(false);
    expect(mockGetHistoriesItems).toHaveBeenLastCalledWith(
      { query: { sort: "updatedAt", limit: "1", cursor: "100_1" } },
      expect.any(Object),
    );
  });
});

describe("useDeleteWatchHistory の楽観的更新", () => {
  const userId = "user_test";
  const queryKey = watchHistoryQueries.index.key(userId);
  const pagesKey = watchHistoryQueries.pages.key(userId, {});

  const seedHistory = (): WatchHistoryIndexResponse => ({
    items: [
      { annictWorkId: 1, state: "WATCHING" },
      { annictWorkId: 2, state: "ON_HOLD" },
    ],
  });

  function createWrapper(client: QueryClient) {
    return function wrapper({ children }: { children: React.ReactNode }) {
      return (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
    };
  }

  function getStates(client: QueryClient) {
    return client.getQueryData<WatchHistoryIndexResponse>(queryKey)?.items;
  }

  let client: QueryClient;
  beforeEach(async () => {
    resetAuth();
    jest.clearAllMocks();
    loggedInUser({ userId });
    setMockClerkState({ getToken: async () => "test-token" });
    client = createTestQueryClient();
  });

  it("delete が成功すると完了時刻を mutation context に記録する", async () => {
    client.setQueryData(queryKey, seedHistory());
    mockDelete.mockResolvedValue({
      ok: true,
      headers: { get: () => "application/json" },
      json: async () => ({ success: true }),
    });

    const { result } = await renderHook(() => useDeleteWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate(1);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [mutation] = client.getMutationCache().getAll();
    const context = mutation?.state.context as
      | { completedAt?: number }
      | undefined;
    expect(context?.completedAt).toBeGreaterThan(0);
  });

  it("API 応答を待たずキャッシュから行を先に消す", async () => {
    client.setQueryData(queryKey, seedHistory());
    let resolveDelete: (v: unknown) => void = () => {};
    mockDelete.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
    );

    const { result } = await renderHook(() => useDeleteWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate(1);
    });

    await waitFor(() =>
      expect(getStates(client)?.map((i) => i.annictWorkId)).toEqual([2]),
    );

    await act(async () => {
      resolveDelete({
        ok: true,
        headers: { get: () => "application/json" },
        json: async () => ({ success: true }),
      });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
  });

  it("削除が失敗したら消した行を元の位置に戻す", async () => {
    client.setQueryData(queryKey, seedHistory());
    mockDelete.mockRejectedValue(
      new ApiRequestError(500, "視聴履歴の削除に失敗しました"),
    );

    const { result } = await renderHook(() => useDeleteWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate(1);
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getStates(client)?.map((i) => i.annictWorkId)).toEqual([1, 2]);
    expect(getStates(client)?.[0]?.state).toBe("WATCHING");
    const error = result.current.error as { rolledBack?: boolean } | null;
    expect(error?.rolledBack).toBe(true);
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
  });

  it("upsert と同じスコープで直列化される（解除 → 再設定の順序を保つ）", async () => {
    client.setQueryData(queryKey, seedHistory());
    const resolvers: Array<{
      resolve: (v: unknown) => void;
      reject: (e: unknown) => void;
    }> = [];
    mockDelete.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          resolvers.push({ resolve, reject });
        }),
    );
    mockPut.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          resolvers.push({ resolve, reject });
        }),
    );

    const { result } = await renderHook(
      () => ({
        remove: useDeleteWatchHistory(),
        upsert: useUpsertWatchHistory(),
      }),
      { wrapper: createWrapper(client) },
    );

    await act(() => {
      result.current.remove.mutate(1);
      result.current.upsert.mutate({
        annictWorkId: 1,
        data: { state: "WATCHED" },
      });
    });
    await waitFor(() => expect(resolvers).toHaveLength(1));

    await act(async () => {
      resolvers[0]?.resolve({
        ok: true,
        headers: { get: () => "application/json" },
        json: async () => ({ success: true }),
      });
    });
    await waitFor(() => expect(resolvers).toHaveLength(2));
    await act(async () => {
      resolvers[1]?.resolve({ ok: true, json: async () => ({}) });
    });
  });

  it("キャッシュに対象行が無くても失敗時は rolledBack=true が付く", async () => {
    mockDelete.mockRejectedValue(
      new ApiRequestError(500, "視聴履歴の削除に失敗しました"),
    );

    const { result } = await renderHook(() => useDeleteWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate(1);
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    const error = result.current.error as { rolledBack?: boolean } | null;
    expect(error?.rolledBack).toBe(true);
  });

  it("削除時にページキャッシュからも楽観除去し、失敗時は復元する", async () => {
    client.setQueryData(queryKey, seedHistory());
    client.setQueryData<InfiniteData<WatchHistoryPageResponse>>(pagesKey, {
      pageParams: [undefined],
      pages: [
        {
          items: [
            {
              id: 1,
              userId,
              annictWorkId: 1,
              state: "WATCHING",
              updatedAt: "2026-01-01T00:00:00.000Z",
              title: "作品A",
              titleKana: null,
              titleEn: null,
              seasonName: null,
              seasonYear: null,
              imageUrl: null,
              resolvedImageUrl: null,
              imageSource: null,
              imageR2Key: null,
              watchersCount: null,
              genres: null,
              hostedImageUrl: null,
            },
          ],
          nextCursor: null,
          totalCount: 1,
          allCount: 2,
        },
      ],
    });
    let rejectDelete: (err: unknown) => void = () => {};
    mockDelete.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectDelete = reject;
        }),
    );

    const { result } = await renderHook(() => useDeleteWatchHistory(), {
      wrapper: createWrapper(client),
    });

    await act(() => {
      result.current.mutate(1);
    });

    await waitFor(() => {
      const page =
        client.getQueryData<InfiniteData<WatchHistoryPageResponse>>(pagesKey)
          ?.pages[0];
      expect(page?.items).toHaveLength(0);
      expect(page?.totalCount).toBe(0);
    });

    await act(async () => {
      rejectDelete(new ApiRequestError(500, "視聴履歴の削除に失敗しました"));
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    const restored =
      client.getQueryData<InfiniteData<WatchHistoryPageResponse>>(pagesKey)
        ?.pages[0];
    expect(restored?.items.map((i) => i.annictWorkId)).toEqual([1]);
    expect(restored?.totalCount).toBe(1);
  });
});

describe("視聴状態を変更した後の共通点", () => {
  const userId = "user_test";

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
    client = createTestQueryClient();
  });

  it("視聴状態の保存・削除後に開いている共通点を再取得する", async () => {
    let commonCount = 0;
    mockGetCommon.mockImplementation(async () => ({
      ok: true,
      json: async () => ({
        watchingTogether: [],
        watchedTogetherCount: commonCount,
        favoriteTogether: [],
        conversationStarters: [],
      }),
    }));
    mockPut.mockImplementation(async () => {
      commonCount = 1;
      return { ok: true, json: async () => ({}) };
    });
    mockDelete.mockImplementation(async () => {
      commonCount = 0;
      return { ok: true, headers: { get: () => "" } };
    });
    const { result } = await renderHook(
      () => ({
        common: useCommonPoints("user_friend"),
        upsert: useUpsertWatchHistory(),
        remove: useDeleteWatchHistory(),
      }),
      { wrapper: createWrapper(client) },
    );
    await waitFor(() =>
      expect(result.current.common.data?.watchedTogetherCount).toBe(0),
    );
    await act(async () => {
      await result.current.upsert.mutateAsync({
        annictWorkId: 1,
        data: { state: "WATCHED" },
      });
    });
    await waitFor(() =>
      expect(result.current.common.data?.watchedTogetherCount).toBe(1),
    );
    await act(async () => {
      await result.current.remove.mutateAsync(1);
    });
    await waitFor(() =>
      expect(result.current.common.data?.watchedTogetherCount).toBe(0),
    );
  });

  it("履歴の read-through 同期でも共通点のキャッシュを無効化する", async () => {
    const commonKey = [...COMMON_POINTS_QUERY_KEY, userId, "user_friend"];
    client.setQueryData(commonKey, {});
    mockGetHistoriesIndex.mockResolvedValue({
      ok: true,
      json: async () => ({ items: [] }),
    });

    const { result } = await renderHook(() => useWatchHistoryIndex(), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryState(commonKey)?.isInvalidated).toBe(true);
  });
});

describe("useWatchHistoryIndex 取得時の作品詳細キャッシュ整合", () => {
  const userId = "user_test";
  const detailKey = (annictWorkId: number) => [
    ...WORK_DETAIL_QUERY_KEY,
    userId,
    annictWorkId,
  ];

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
    client = createTestQueryClient();
  });

  it("同期後の履歴と state が食い違う詳細キャッシュだけを無効化する", async () => {
    client.setQueryData(detailKey(1), {
      work: { annictWorkId: 1, state: "WATCHED" },
    });
    client.setQueryData(detailKey(2), {
      work: { annictWorkId: 2, state: "WATCHED" },
    });
    client.setQueryData([...WORK_DETAIL_QUERY_KEY, "other_user", 1], {
      work: { annictWorkId: 1, state: "WATCHED" },
    });
    mockGetHistoriesIndex.mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          { annictWorkId: 1, state: "WATCHING" },
          { annictWorkId: 2, state: "WATCHED" },
        ],
      }),
    });

    const { result } = await renderHook(() => useWatchHistoryIndex(), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryState(detailKey(1))?.isInvalidated).toBe(true);
    expect(client.getQueryState(detailKey(2))?.isInvalidated ?? false).toBe(
      false,
    );
    expect(
      client.getQueryState([...WORK_DETAIL_QUERY_KEY, "other_user", 1])
        ?.isInvalidated ?? false,
    ).toBe(false);
  });

  it("履歴から消えた（ステータス解除された）作品の詳細キャッシュも無効化する", async () => {
    client.setQueryData(detailKey(9), {
      work: { annictWorkId: 9, state: "WATCHING" },
    });
    mockGetHistoriesIndex.mockResolvedValue({
      ok: true,
      json: async () => ({ items: [] }),
    });

    const { result } = await renderHook(() => useWatchHistoryIndex(), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryState(detailKey(9))?.isInvalidated).toBe(true);
  });
});

describe("useWorkDetail 取得時の履歴キャッシュ追従", () => {
  const userId = "user_test";
  const queryKey = watchHistoryQueries.index.key(userId);

  function createWrapper(client: QueryClient) {
    return function wrapper({ children }: { children: React.ReactNode }) {
      return (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
    };
  }

  function getStates(client: QueryClient) {
    return client.getQueryData<WatchHistoryIndexResponse>(queryKey)?.items;
  }

  let client: QueryClient;
  beforeEach(async () => {
    resetAuth();
    jest.clearAllMocks();
    loggedInUser({ userId });
    setMockClerkState({ getToken: async () => "test-token" });
    client = createTestQueryClient();
  });

  it("詳細の方が新しい state なら履歴キャッシュの該当行を書き換える", async () => {
    client.setQueryData<WatchHistoryIndexResponse>(queryKey, {
      items: [
        { annictWorkId: 1, state: "WATCHED" },
        { annictWorkId: 2, state: "ON_HOLD" },
      ],
    });
    mockGetWork.mockResolvedValue({
      ok: true,
      json: async () => ({ work: { annictWorkId: 1, state: "WATCHING" } }),
    });

    const { result } = await renderHook(() => useWorkDetail(1), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(getStates(client)?.[0]?.state).toBe("WATCHING");
    expect(getStates(client)?.[1]?.state).toBe("ON_HOLD");
  });

  it("詳細の state が null（解除済み）なら履歴キャッシュから行を除く", async () => {
    client.setQueryData<WatchHistoryIndexResponse>(queryKey, {
      items: [
        { annictWorkId: 1, state: "WATCHED" },
        { annictWorkId: 2, state: "WATCHING" },
      ],
    });
    mockGetWork.mockResolvedValue({
      ok: true,
      json: async () => ({ work: { annictWorkId: 1, state: null } }),
    });

    const { result } = await renderHook(() => useWorkDetail(1), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(getStates(client)?.map((i) => i.annictWorkId)).toEqual([2]);
  });

  it("履歴キャッシュに無い作品は行を捏造しない", async () => {
    client.setQueryData<WatchHistoryIndexResponse>(queryKey, {
      items: [{ annictWorkId: 2, state: "WATCHING" }],
    });
    mockGetWork.mockResolvedValue({
      ok: true,
      json: async () => ({ work: { annictWorkId: 1, state: "WATCHING" } }),
    });

    const { result } = await renderHook(() => useWorkDetail(1), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(getStates(client)?.map((i) => i.annictWorkId)).toEqual([2]);
  });

  it("部分追従しても履歴クエリの取得時刻は維持される（全件同期の鮮度を上げない）", async () => {
    const past = Date.now() - 10 * 60 * 1000;
    client.setQueryData<WatchHistoryIndexResponse>(
      queryKey,
      { items: [{ annictWorkId: 1, state: "WATCHED" }] },
      { updatedAt: past },
    );
    mockGetWork.mockResolvedValue({
      ok: true,
      json: async () => ({ work: { annictWorkId: 1, state: "WATCHING" } }),
    });

    const { result } = await renderHook(() => useWorkDetail(1), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(getStates(client)?.[0]?.state).toBe("WATCHING");
    expect(client.getQueryState(queryKey)?.dataUpdatedAt).toBe(past);
  });

  it("詳細と一致する履歴では取得時刻もデータも変えない", async () => {
    const past = Date.now() - 10 * 60 * 1000;
    client.setQueryData<WatchHistoryIndexResponse>(
      queryKey,
      { items: [{ annictWorkId: 1, state: "WATCHING" }] },
      { updatedAt: past },
    );
    mockGetWork.mockResolvedValue({
      ok: true,
      json: async () => ({ work: { annictWorkId: 1, state: "WATCHING" } }),
    });

    const { result } = await renderHook(() => useWorkDetail(1), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryState(queryKey)?.dataUpdatedAt).toBe(past);
  });

  it("履歴キャッシュに無い作品の詳細でも取得時刻は変わらない", async () => {
    const past = Date.now() - 10 * 60 * 1000;
    client.setQueryData<WatchHistoryIndexResponse>(
      queryKey,
      { items: [{ annictWorkId: 2, state: "WATCHING" }] },
      { updatedAt: past },
    );
    mockGetWork.mockResolvedValue({
      ok: true,
      json: async () => ({ work: { annictWorkId: 1, state: "WATCHING" } }),
    });

    const { result } = await renderHook(() => useWorkDetail(1), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryState(queryKey)?.dataUpdatedAt).toBe(past);
  });

  it("履歴の書き込みミューテーション中は履歴キャッシュを上書きしない", async () => {
    client.setQueryData<WatchHistoryIndexResponse>(queryKey, {
      items: [{ annictWorkId: 1, state: "WATCHED" }],
    });
    let resolvePut: (v: unknown) => void = () => {};
    mockPut.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePut = resolve;
        }),
    );
    mockGetWork.mockResolvedValue({
      ok: true,
      json: async () => ({ work: { annictWorkId: 1, state: "WATCHING" } }),
    });

    const { result } = await renderHook(
      () => ({
        upsert: useUpsertWatchHistory(),
        detail: useWorkDetail(1),
      }),
      { wrapper: createWrapper(client) },
    );

    await act(() => {
      result.current.upsert.mutate({
        annictWorkId: 1,
        data: { state: "ON_HOLD" },
      });
    });
    await waitFor(() => expect(getStates(client)?.[0]?.state).toBe("ON_HOLD"));
    await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));

    expect(getStates(client)?.[0]?.state).toBe("ON_HOLD");
    await act(async () => {
      resolvePut({ ok: true, json: async () => ({}) });
    });
  });
});
