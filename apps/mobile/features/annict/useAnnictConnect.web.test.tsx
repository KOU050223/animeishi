/**
 * @jest-environment <rootDir>/jest.jsdom-env.cjs
 */
import { createElement } from "react";
import { renderHook, act, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import * as Sentry from "@sentry/react-native";
import { captureAnalyticsEvent } from "@mobile/lib/analytics/client";
import { ANNICT_FUNNEL_EVENT } from "@animeishi/observability";

import {
  useAnnictConnect,
  ANNICT_STATE_STORAGE_KEY,
  ANNICT_FUNNEL_SURFACE_STORAGE_KEY,
} from "@mobile/features/annict/useAnnictConnect.web";

const mockDisconnectPost = jest.fn();
const mockApiFetch = jest.fn((..._args: unknown[]) => jest.fn());
jest.mock("@mobile/lib/api", () => ({
  readOkJson: (res: { json(): Promise<unknown> }) => res.json(),
  apiClient: {
    me: {
      annict: {
        disconnect: { $post: (...a: unknown[]) => mockDisconnectPost(...a) },
      },
    },
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  clerkSessionToken: async () => "clerk_jwt",
}));

jest.mock("@clerk/expo", () => ({
  useAuth: () => ({ getToken: async () => "clerk_jwt" }),
}));

const ORIGINAL_ENV = process.env.EXPO_PUBLIC_ANNICT_CLIENT_ID;
const ORIGINAL_WEB_REDIRECT = process.env.EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI;

function makeWrapper() {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return ({ children }: { children: React.ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
}

describe("useAnnictConnect (web)", () => {
  let hrefValue = "";
  const originalLocation = window.location;

  beforeEach(async () => {
    process.env.EXPO_PUBLIC_ANNICT_CLIENT_ID = "test_client_id";
    delete process.env.EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI;
    mockDisconnectPost.mockReset().mockResolvedValue({ ok: true });
    jest.mocked(captureAnalyticsEvent).mockClear();
    jest.mocked(Sentry.flush).mockClear();
    window.sessionStorage.clear();
    hrefValue = "";
    // jsdom によっては crypto.randomUUID が無いため、テスト用に固定値を注入する。
    if (typeof globalThis.crypto?.randomUUID !== "function") {
      Object.defineProperty(globalThis, "crypto", {
        configurable: true,
        value: Object.assign({}, globalThis.crypto, {
          randomUUID: () => "test-state-uuid",
        }),
      });
    }
    // jsdom の location は読み取り専用のため、href の getter/setter を差し替えて
    // 遷移先 URL を捕捉する（origin は既定の http://localhost を使う）。
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        origin: originalLocation.origin,
        get href() {
          return hrefValue;
        },
        set href(v: string) {
          hrefValue = v;
        },
      },
    });
  });

  afterEach(async () => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
    process.env.EXPO_PUBLIC_ANNICT_CLIENT_ID = ORIGINAL_ENV;
    process.env.EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI = ORIGINAL_WEB_REDIRECT;
  });

  it("connect: state を sessionStorage に保存し authorize へ遷移する", async () => {
    const { result } = await renderHook(() => useAnnictConnect(), {
      wrapper: makeWrapper(),
    });

    let res: Awaited<ReturnType<typeof result.current.connect>> | undefined;
    await act(async () => {
      res = await result.current.connect();
    });

    expect(res).toEqual({ status: "success" });
    const state = window.sessionStorage.getItem(ANNICT_STATE_STORAGE_KEY);
    expect(state).toBeTruthy();
    expect(hrefValue).toContain("https://api.annict.com/oauth/authorize");
    expect(hrefValue).toContain(`state=${state}`);
    expect(hrefValue).toContain("client_id=test_client_id");
    expect(hrefValue).toContain(encodeURIComponent("/annict"));
    expect(Sentry.flush).toHaveBeenCalled();
  });

  it("connect: state に戻り先オリジンを埋め込む（正規側での中継用）", async () => {
    const { result } = await renderHook(() => useAnnictConnect(), {
      wrapper: makeWrapper(),
    });

    await act(async () => {
      await result.current.connect();
    });

    const state = window.sessionStorage.getItem(ANNICT_STATE_STORAGE_KEY);
    const [encodedOrigin, random] = (state ?? "").split(".");
    expect(Buffer.from(encodedOrigin ?? "", "base64url").toString()).toBe(
      "http://localhost",
    );
    expect(random).toBeTruthy();
    const authorizeUrl = new URL(hrefValue);
    expect(authorizeUrl.searchParams.get("state")).toBe(state);
    expect(authorizeUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost/annict",
    );
  });

  it("connect: EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI があればそれを redirect_uri に使う", async () => {
    process.env.EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI =
      "https://animeishi-web-production.uozumi05.workers.dev/annict";
    const { result } = await renderHook(() => useAnnictConnect(), {
      wrapper: makeWrapper(),
    });

    await act(async () => {
      await result.current.connect();
    });

    const authorizeUrl = new URL(hrefValue);
    expect(authorizeUrl.searchParams.get("redirect_uri")).toBe(
      "https://animeishi-web-production.uozumi05.workers.dev/annict",
    );
    const state = authorizeUrl.searchParams.get("state") ?? "";
    const [encodedOrigin] = state.split(".");
    expect(Buffer.from(encodedOrigin ?? "", "base64url").toString()).toBe(
      "http://localhost",
    );
  });

  it("connect: surface を sessionStorage に退避し、遷移時点では oauth_result を送らない", async () => {
    const { result } = await renderHook(() => useAnnictConnect(), {
      wrapper: makeWrapper(),
    });

    await act(async () => {
      await result.current.connect({ surface: "anime_list" });
    });

    expect(
      window.sessionStorage.getItem(ANNICT_FUNNEL_SURFACE_STORAGE_KEY),
    ).toBe("anime_list");
    const oauthResults = jest
      .mocked(captureAnalyticsEvent)
      .mock.calls.filter(
        ([, attrs]) => attrs["annict.step"] === "oauth_result",
      );
    expect(oauthResults).toHaveLength(0);
  });

  it("connect: sessionStorage 不可では遷移せず oauth_result を error で送る", async () => {
    // setItem は Storage.prototype 上にありインスタンスへは spy できないため
    // プロトタイプを差し替える。
    const setItemSpy = jest
      .spyOn(window.Storage.prototype, "setItem")
      .mockImplementationOnce(() => {
        throw new Error("denied");
      });
    const { result } = await renderHook(() => useAnnictConnect(), {
      wrapper: makeWrapper(),
    });

    let res: Awaited<ReturnType<typeof result.current.connect>> | undefined;
    await act(async () => {
      res = await result.current.connect({ surface: "home_card" });
    });

    expect(res).toEqual({ status: "error", reason: "storage_unavailable" });
    expect(hrefValue).toBe("");
    await waitFor(() =>
      expect(captureAnalyticsEvent).toHaveBeenCalledWith(
        ANNICT_FUNNEL_EVENT,
        expect.objectContaining({
          "annict.step": "oauth_result",
          "annict.surface": "home_card",
          "annict.result": "error",
          "annict.reason": "storage_unavailable",
        }),
      ),
    );
    setItemSpy.mockRestore();
  });

  it("disconnect: サーバーの disconnect を Clerk JWT 付きで呼ぶ", async () => {
    const { result } = await renderHook(() => useAnnictConnect(), {
      wrapper: makeWrapper(),
    });

    await act(async () => {
      await result.current.disconnect();
    });

    await waitFor(() => expect(mockDisconnectPost).toHaveBeenCalledTimes(1));
    const [, options] = mockDisconnectPost.mock.calls[0];
    expect(options.fetch).toEqual(expect.any(Function));
  });

  it("disconnect: 評価クエリのキャッシュを破棄する", async () => {
    const removeSpy = jest.spyOn(QueryClient.prototype, "removeQueries");
    const { result } = await renderHook(() => useAnnictConnect(), {
      wrapper: makeWrapper(),
    });

    await act(async () => {
      await result.current.disconnect();
    });

    expect(removeSpy).toHaveBeenCalledWith({ queryKey: ["work-ratings"] });
  });
});
