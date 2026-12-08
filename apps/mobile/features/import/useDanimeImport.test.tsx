import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  useBulkRegisterWatchHistory,
  useDanimeMatch,
} from "@/features/import/useDanimeImport";
import { COMMON_POINTS_QUERY_KEY } from "@/features/users/useCommonPoints";
import { ApiRequestError } from "@/lib/apiError";
import { DANIME_EXTRACT_SCHEMA_VERSION } from "@animeishi/danime-core";
import type {
  DanimeAnnictWork,
  DanimeExtractedLists,
  DanimeMatchItem,
} from "@animeishi/danime-core";
import { loggedInUser, resetAuth } from "@/test-utils/auth";
import { createTestQueryClient } from "@/test-utils/queryClient";
import { setMockClerkState } from "@/__mocks__/@clerk/expo";

const mockMatchPost = jest.fn();
const mockBulkPost = jest.fn();
const mockApiFetch = jest.fn((..._args: unknown[]) => jest.fn());
jest.mock("@/lib/api", () => ({
  apiClient: {
    me: {
      import: {
        danime: {
          match: { $post: (...args: unknown[]) => mockMatchPost(...args) },
        },
      },
      "watch-histories": {
        bulk: { $post: (...args: unknown[]) => mockBulkPost(...args) },
      },
    },
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

jest.mock("@/features/annict", () => ({
  buildAnnictAuthHeader: async () => ({ "X-Annict-Token": "annict_tok" }),
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function listsOf(count: number): DanimeExtractedLists {
  return {
    schemaVersion: DANIME_EXTRACT_SCHEMA_VERSION,
    completed: [],
    history: Array.from({ length: count }, (_, i) => ({
      workId: `w${i}`,
      title: `作品${i}`,
      partIds: [`p${i}`],
    })),
  };
}

function okResponse(works: { danimeWorkId: string; title: string }[]) {
  const results: DanimeMatchItem[] = works.map((w) => ({
    danimeWorkId: w.danimeWorkId,
    title: w.title,
    targetState: "WATCHING",
    status: "none",
    work: null,
    candidates: [],
  }));
  return {
    ok: true,
    json: async () => ({
      results,
      stats: {
        firstPassSearches: 1,
        secondPassSearches: 0,
        retries: 0,
        elapsedMs: 1,
      },
    }),
  };
}

function annictWork(annictWorkId: number, title?: string): DanimeAnnictWork {
  return {
    annictWorkId,
    nodeId: `Work-${annictWorkId}`,
    title: title ?? `Annict作品${annictWorkId}`,
    titleKana: null,
    titleEn: null,
    seasonName: null,
    seasonYear: null,
    imageUrl: null,
    malAnimeId: null,
  };
}

function exactResponse(
  works: { danimeWorkId: string; title: string }[],
  workFor: (danimeWorkId: string) => DanimeAnnictWork = (id) =>
    annictWork(Number(id.slice(1))),
) {
  const results: DanimeMatchItem[] = works.map((w) => ({
    danimeWorkId: w.danimeWorkId,
    title: w.title,
    targetState: "WATCHING",
    status: "exact",
    work: workFor(w.danimeWorkId),
    candidates: [],
  }));
  return {
    ok: true,
    json: async () => ({ results }),
  };
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetAuth();
  loggedInUser({ userId: "user_me" });
  setMockClerkState({ getToken: async () => "clerk_jwt" });
});

describe("useDanimeMatch", () => {
  it("works を 100 件ごとに分割して逐次送信し、結果を結合する", async () => {
    mockMatchPost.mockImplementation(async ({ json }) =>
      okResponse(json.works),
    );
    const { result } = await renderHook(() => useDanimeMatch(), { wrapper });
    await act(async () => {
      result.current.mutate({ lists: listsOf(250) });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockMatchPost).toHaveBeenCalledTimes(3);
    const sentSizes = mockMatchPost.mock.calls.map(
      ([arg]) => (arg as { json: { works: unknown[] } }).json.works.length,
    );
    expect(sentSizes).toEqual([100, 100, 50]);
    for (const size of sentSizes) {
      expect(size).toBeLessThanOrEqual(100);
    }
    const out = result.current.data;
    expect(out?.items).toHaveLength(250);
    expect(out?.items[0]?.danimeWorkId).toBe("w0");
    expect(out?.items[249]?.danimeWorkId).toBe("w249");
    expect(out?.stats?.firstPassSearches).toBe(3);
  });

  it("チャンク越しで正規化タイトルが同じ別作品が exact 確定したら candidates に降格する", async () => {
    const lists = listsOf(150);
    mockMatchPost.mockImplementation(async ({ json }) =>
      exactResponse(json.works, (id) =>
        id === "w0"
          ? annictWork(0, "テスト作品")
          : id === "w100"
            ? annictWork(100, "テスト・作品")
            : annictWork(Number(id.slice(1))),
      ),
    );
    const { result } = await renderHook(() => useDanimeMatch(), { wrapper });
    await act(async () => {
      result.current.mutate({ lists });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const out = result.current.data;
    expect(out?.items).toHaveLength(150);
    const first = out?.items[0];
    const second = out?.items[100];
    expect(first?.status).toBe("candidates");
    expect(first?.work).toBeNull();
    expect(first?.candidates.map((c) => c.annictWorkId)).toEqual([0, 100]);
    expect(second?.status).toBe("candidates");
    expect(second?.work).toBeNull();
    expect(second?.candidates.map((c) => c.annictWorkId)).toEqual([0, 100]);
    expect(out?.items[1]?.status).toBe("exact");
  });

  it("API エラー JSON の code を ApiRequestError に載せ、本文はメッセージに含めない", async () => {
    mockMatchPost.mockImplementation(async ({ json }) =>
      okResponse(json.works),
    );
    const { result } = await renderHook(() => useDanimeMatch(), { wrapper });
    await act(async () => {
      result.current.mutate({ lists: listsOf(1) });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const options = mockApiFetch.mock.calls
      .map(
        (call) =>
          call[0] as { onHttpError?: (res: Response) => Promise<Error> },
      )
      .find((opts) => typeof opts.onHttpError === "function");
    expect(options).toBeDefined();
    const error = (await options!.onHttpError!(
      new Response(
        JSON.stringify({
          error: "Annict との通信に失敗しました",
          code: "annict_upstream",
        }),
        { status: 502 },
      ),
    )) as ApiRequestError;
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error.status).toBe(502);
    expect(error.code).toBe("annict_upstream");
    expect(error.message).not.toContain("annict_upstream");
  });

  it("match / bulk は Annict トークンを apiFetch 経由で付ける", async () => {
    mockMatchPost.mockImplementation(async ({ json }) =>
      okResponse(json.works),
    );
    const { result } = await renderHook(() => useDanimeMatch(), { wrapper });
    await act(async () => {
      result.current.mutate({ lists: listsOf(1) });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockApiFetch).toHaveBeenCalledWith(
      expect.objectContaining({ annict: true }),
    );

    mockApiFetch.mockClear();
    mockBulkPost.mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ annictWorkId: 1, ok: true }],
        aborted: false,
      }),
    });
    const { result: bulkResult } = await renderHook(
      () => useBulkRegisterWatchHistory(),
      { wrapper },
    );
    await act(async () => {
      await bulkResult.current.mutateAsync({
        entries: [{ annictWorkId: 1, state: "WATCHED" }],
      });
    });
    await waitFor(() => expect(bulkResult.current.isSuccess).toBe(true));
    expect(mockApiFetch).toHaveBeenCalledWith(
      expect.objectContaining({ annict: true }),
    );
  });

  it("チャンク越しで同じ annictWorkId に確定した場合は exact のまま", async () => {
    const lists = listsOf(150);
    mockMatchPost.mockImplementation(async ({ json }) =>
      exactResponse(json.works, () => annictWork(999)),
    );
    const { result } = await renderHook(() => useDanimeMatch(), { wrapper });
    await act(async () => {
      result.current.mutate({ lists });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data?.items[0]?.status).toBe("exact");
    expect(result.current.data?.items[100]?.status).toBe("exact");
  });

  it("pending として返された作品は次のリクエストで再送し、全件確定する", async () => {
    let firstRound = true;
    mockMatchPost.mockImplementation(async ({ json }) => {
      const isFirst = firstRound;
      firstRound = false;
      return {
        ok: true,
        json: async () => ({
          results: (
            json.works as { danimeWorkId: string; title: string }[]
          ).map((w) =>
            isFirst && w.danimeWorkId === "w1"
              ? {
                  danimeWorkId: w.danimeWorkId,
                  title: w.title,
                  targetState: "WATCHING",
                  status: "pending",
                  work: null,
                  candidates: [],
                }
              : {
                  danimeWorkId: w.danimeWorkId,
                  title: w.title,
                  targetState: "WATCHING",
                  status: "exact",
                  work: annictWork(Number(w.danimeWorkId.slice(1))),
                  candidates: [],
                },
          ),
          stats: {
            firstPassSearches: 1,
            secondPassSearches: 0,
            retries: 0,
            pending: isFirst ? 1 : 0,
            elapsedMs: 10,
          },
        }),
      };
    });
    const { result } = await renderHook(() => useDanimeMatch(), { wrapper });
    await act(async () => {
      result.current.mutate({ lists: listsOf(2) });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockMatchPost).toHaveBeenCalledTimes(2);
    const resent = mockMatchPost.mock.calls[1]?.[0] as {
      json: { works: { danimeWorkId: string }[] };
    };
    expect(resent.json.works.map((w) => w.danimeWorkId)).toEqual(["w1"]);
    expect(result.current.data?.items.every((i) => i.status === "exact")).toBe(
      true,
    );
    expect(result.current.data?.stats?.pending).toBe(0);
  });

  it("1 ラウンドで 1 件も確定しない場合は再送を打ち切り pending のまま返す", async () => {
    mockMatchPost.mockImplementation(async ({ json }) => ({
      ok: true,
      json: async () => ({
        results: (json.works as { danimeWorkId: string; title: string }[]).map(
          (w) => ({
            danimeWorkId: w.danimeWorkId,
            title: w.title,
            targetState: "WATCHING",
            status: "pending",
            work: null,
            candidates: [],
          }),
        ),
      }),
    }));
    const { result } = await renderHook(() => useDanimeMatch(), { wrapper });
    await act(async () => {
      result.current.mutate({ lists: listsOf(3) });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockMatchPost).toHaveBeenCalledTimes(1);
    expect(
      result.current.data?.items.every((i) => i.status === "pending"),
    ).toBe(true);
  });
});

describe("useBulkRegisterWatchHistory", () => {
  it("一括登録が完了したら共通点のキャッシュを無効化する", async () => {
    const client = createTestQueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const commonKey = [...COMMON_POINTS_QUERY_KEY, "user_me", "user_friend"];
    client.setQueryData(commonKey, {});
    mockBulkPost.mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ annictWorkId: 1, ok: true }],
        aborted: false,
      }),
    });
    const bulkWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = await renderHook(() => useBulkRegisterWatchHistory(), {
      wrapper: bulkWrapper,
    });
    await act(async () => {
      await result.current.mutateAsync({
        entries: [{ annictWorkId: 1, state: "WATCHED" }],
      });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.getQueryState(commonKey)?.isInvalidated).toBe(true);
  });
});
