import { renderHook, act, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import React from "react";
import { captureAnalyticsEvent } from "@mobile/lib/analytics/client";
import { ANNICT_FUNNEL_EVENT } from "@animeishi/observability";
import { ApiRequestError } from "@mobile/lib/apiError";
import { getAuthMock, loggedInUser, resetAuth } from "@mobile/test-utils/auth";

process.env.EXPO_PUBLIC_ANNICT_CLIENT_ID = "test-client-id";
const {
  useAnnictConnect,
} = require("@mobile/features/annict/useAnnictConnect");

const mockOpenAuthSession = jest.fn();
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (...args: unknown[]) => mockOpenAuthSession(...args),
}));
jest.mock("expo-linking", () => ({
  createURL: () => "animeishi://annict",
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () => "test-state",
}));
jest.mock("@mobile/lib/annictToken/storage", () => ({
  annictTokenStorage: { set: jest.fn(), remove: jest.fn(), get: jest.fn() },
}));
const mockApiFetch = jest.fn((..._args: unknown[]) => jest.fn());
jest.mock("@mobile/lib/api", () => ({
  readOkJson: (res: { json(): Promise<unknown> }) => res.json(),
  apiClient: {
    me: { annict: { exchange: { native: { $post: jest.fn() } } } },
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  clerkSessionToken: async () => "clerk_jwt",
}));

const { apiClient } = jest.requireMock<{
  apiClient: { me: { annict: { exchange: { native: { $post: jest.Mock } } } } };
}>("@mobile/lib/api");

const funnelCalls = () =>
  jest
    .mocked(captureAnalyticsEvent)
    .mock.calls.filter(([message]) => message === ANNICT_FUNNEL_EVENT)
    .map(([, attributes]) => attributes);

beforeEach(async () => {
  jest.clearAllMocks();
  resetAuth();
  loggedInUser();
  getAuthMock().getToken = async () => "clerk_jwt";
});

function wrapper({ children }: { children: React.ReactNode }) {
  const client = createTestQueryClient();
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useAnnictConnect の in-flight ガード", () => {
  it("連携が進行中の間は二重起動せず、2 回目は cancelled を返す", async () => {
    let resolveAuth: (v: { type: string }) => void = () => {};
    mockOpenAuthSession.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAuth = resolve;
        }),
    );

    const { result } = await renderHook(() => useAnnictConnect(), { wrapper });

    let firstPromise!: Promise<{ status: string }>;
    await act(() => {
      firstPromise = result.current.connect();
      firstPromise.catch(() => {});
    });

    let secondResult!: { status: string };
    await act(async () => {
      secondResult = await result.current.connect();
    });
    expect(secondResult.status).toBe("cancelled");
    expect(mockOpenAuthSession).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveAuth({ type: "cancel" });
      await firstPromise;
    });

    mockOpenAuthSession.mockResolvedValueOnce({ type: "cancel" });
    await act(async () => {
      await result.current.connect();
    });
    expect(mockOpenAuthSession).toHaveBeenCalledTimes(2);
  });

  it("isConnecting は進行中に true、完了後に false へ戻る", async () => {
    let resolveAuth: (v: { type: string }) => void = () => {};
    mockOpenAuthSession.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAuth = resolve;
        }),
    );

    const { result } = await renderHook(() => useAnnictConnect(), { wrapper });

    let p!: Promise<{ status: string }>;
    await act(() => {
      p = result.current.connect();
    });
    await waitFor(() => expect(result.current.isConnecting).toBe(true));

    await act(async () => {
      resolveAuth({ type: "cancel" });
      await p;
    });
    expect(result.current.isConnecting).toBe(false);
  });
});

describe("ファネル計測（oauth_result）", () => {
  it("ブラウザでキャンセルされたら cancelled を送る", async () => {
    mockOpenAuthSession.mockResolvedValueOnce({ type: "cancel" });
    const { result } = await renderHook(() => useAnnictConnect(), { wrapper });

    await act(async () => {
      await result.current.connect({ surface: "watch_history" });
    });

    await waitFor(() => expect(funnelCalls()).toHaveLength(1));
    expect(funnelCalls()[0]).toMatchObject({
      "annict.step": "oauth_result",
      "annict.surface": "watch_history",
      "annict.result": "cancelled",
    });
  });

  it("exchange 失敗で error/exchange_failed を送る", async () => {
    mockOpenAuthSession.mockResolvedValueOnce({
      type: "success",
      url: "animeishi://annict?code=abc&state=test-state",
    });
    apiClient.me.annict.exchange.native.$post.mockRejectedValueOnce(
      new ApiRequestError(500, "boom"),
    );
    const { result } = await renderHook(() => useAnnictConnect(), { wrapper });

    await act(async () => {
      await result.current.connect({ surface: "anime_list" });
    });

    await waitFor(() => expect(funnelCalls()).toHaveLength(1));
    expect(funnelCalls()[0]).toMatchObject({
      "annict.step": "oauth_result",
      "annict.surface": "anime_list",
      "annict.result": "error",
      "annict.reason": "exchange_failed",
    });
  });

  it("成功で success を送る。user_key はハッシュ化される", async () => {
    mockOpenAuthSession.mockResolvedValueOnce({
      type: "success",
      url: "animeishi://annict?code=abc&state=test-state",
    });
    apiClient.me.annict.exchange.native.$post.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ accessToken: "annict_token" }),
    });
    const { result } = await renderHook(() => useAnnictConnect(), { wrapper });

    let res: unknown;
    await act(async () => {
      res = await result.current.connect({ surface: "tier_list" });
    });

    expect(res).toEqual({ status: "success" });
    await waitFor(() => expect(funnelCalls()).toHaveLength(1));
    const attrs = funnelCalls()[0];
    expect(attrs).toMatchObject({
      "annict.step": "oauth_result",
      "annict.surface": "tier_list",
      "annict.result": "success",
    });
    expect(attrs?.["annict.user_key"]).not.toBe("user_test");
  });

  it("進行中の再入では oauth_result を送らない", async () => {
    let resolveAuth: (v: { type: string }) => void = () => {};
    mockOpenAuthSession.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAuth = resolve;
        }),
    );
    const { result } = await renderHook(() => useAnnictConnect(), { wrapper });

    let first!: Promise<unknown>;
    await act(() => {
      first = result.current.connect({ surface: "anime_list" });
    });
    await act(async () => {
      await result.current.connect({ surface: "anime_list" });
    });

    await act(async () => {
      resolveAuth({ type: "cancel" });
      await first;
    });

    await waitFor(() => expect(funnelCalls()).toHaveLength(1));
    expect(funnelCalls()[0]?.["annict.result"]).toBe("cancelled");
  });
});

describe("評価クエリのキャッシュ扱い（issue #416 レビュー）", () => {
  it("連携成功で評価クエリを無効化し Annict 初期評価を取り直す", async () => {
    mockOpenAuthSession.mockResolvedValueOnce({
      type: "success",
      url: "animeishi://annict?code=abc&state=test-state",
    });
    apiClient.me.annict.exchange.native.$post.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ accessToken: "annict_token" }),
    });
    const invalidateSpy = jest.spyOn(
      QueryClient.prototype,
      "invalidateQueries",
    );
    const { result } = await renderHook(() => useAnnictConnect(), { wrapper });

    await act(async () => {
      await result.current.connect();
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["work-ratings"],
    });
  });

  it("解除で評価クエリのキャッシュを破棄する", async () => {
    const removeSpy = jest.spyOn(QueryClient.prototype, "removeQueries");
    const { result } = await renderHook(() => useAnnictConnect(), { wrapper });

    await act(async () => {
      await result.current.disconnect();
    });

    expect(removeSpy).toHaveBeenCalledWith({ queryKey: ["work-ratings"] });
  });
});
