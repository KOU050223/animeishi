import { useRef, useState } from "react";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import * as Crypto from "expo-crypto";
import { useAuth } from "@clerk/expo";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiClient, apiFetch, clerkSessionToken } from "@mobile/lib/api";
import { ApiRequestError } from "@mobile/lib/apiError";
import { annictTokenStorage } from "@mobile/lib/annictToken/storage";
import {
  buildAnnictStubCallbackUrl,
  buildAuthorizeUrl,
  isAnnictE2eStub,
  parseAuthCallback,
} from "./oauth";
import { ANNICT_CONNECTION_QUERY_KEY } from "./connectionKey";
import { trackAnnictFunnel } from "./funnel";
import { refetchWorksAfterAnnictConnect } from "./afterConnect";
import { WATCH_HISTORY_QUERY_KEY } from "@mobile/features/watch-history/watchHistoryKey";
import type {
  AnnictConnectOptions,
  AnnictConnectResult,
} from "./useAnnictConnect";
import { ACHIEVEMENTS_QUERY_KEY } from "@mobile/lib/queries/achievements";
import { workQueries } from "@mobile/lib/queries/works";
import { workRatingQueries } from "@mobile/lib/queries/workRatings";

const ANNICT_CLIENT_ID = process.env.EXPO_PUBLIC_ANNICT_CLIENT_ID ?? "";
const ANNICT_NATIVE_REDIRECT_URI =
  process.env.EXPO_PUBLIC_ANNICT_NATIVE_REDIRECT_URI ?? "";

// Annict アプリ設定に登録した deep link。authorize / token 交換の双方で一致させる。
// Linking.createURL は expo-constants のマニフェストを要求し、モジュールロード時に
// 評価するとマニフェスト未設定のテスト環境（barrel 経由 import）で落ちる。
// connect 実行時に遅延評価することで副作用をフローの内側に閉じ込める。
export function resolveNativeAnnictRedirectUri({
  configuredRedirectUri,
  createURL,
}: {
  configuredRedirectUri?: string;
  createURL: (path: string) => string;
}): string {
  return configuredRedirectUri?.trim() || createURL("annict");
}

function getRedirectUri(): string {
  return resolveNativeAnnictRedirectUri({
    configuredRedirectUri: ANNICT_NATIVE_REDIRECT_URI,
    createURL: Linking.createURL,
  });
}

// try/finally を含むため React Compiler が最適化できず、フック内に置くと
// 自動メモ化が効かなくなる。モジュール関数として切り出す（features/auth/useSignOut.ts と同じ形）。
function finishNativeConnect(
  result: AnnictConnectResult,
  surface: AnnictConnectOptions["surface"],
  userId: string | null | undefined,
): AnnictConnectResult {
  trackAnnictFunnel({
    step: "oauth_result",
    surface,
    userId,
    result: result.status,
    reason: result.status === "error" ? result.reason : undefined,
  });
  return result;
}

async function runNativeAnnictConnect({
  options,
  userId,
  inFlightRef,
  setIsConnecting,
  queryClient,
}: {
  options?: AnnictConnectOptions | undefined;
  userId: string | null | undefined;
  inFlightRef: { current: boolean };
  setIsConnecting: (connecting: boolean) => void;
  queryClient: QueryClient;
}): Promise<AnnictConnectResult> {
  const finish = (result: AnnictConnectResult): AnnictConnectResult =>
    finishNativeConnect(result, options?.surface, userId);

  if (!ANNICT_CLIENT_ID) {
    return finish({ status: "error", reason: "not_configured" });
  }
  if (inFlightRef.current) {
    return { status: "cancelled" };
  }
  inFlightRef.current = true;

  setIsConnecting(true);
  try {
    const redirectUri = getRedirectUri();
    const state = Crypto.randomUUID();
    const authorizeUrl = buildAuthorizeUrl({
      clientId: ANNICT_CLIENT_ID,
      redirectUri,
      state,
    });

    const result = isAnnictE2eStub()
      ? {
          type: "success" as const,
          url: buildAnnictStubCallbackUrl(redirectUri, state),
        }
      : await WebBrowser.openAuthSessionAsync(authorizeUrl, redirectUri);

    if (result.type === "cancel" || result.type === "dismiss") {
      return finish({ status: "cancelled" });
    }
    if (result.type !== "success") {
      return finish({ status: "error", reason: "browser_failed" });
    }

    const parsed = parseAuthCallback(result.url, state);
    if (!parsed.ok) {
      return finish({ status: "error", reason: parsed.error });
    }

    const clerkToken = await clerkSessionToken();
    if (!clerkToken) {
      return finish({ status: "error", reason: "unauthorized" });
    }

    const res = await apiClient.me.annict.exchange.native
      .$post(
        { json: { code: parsed.code, redirectUri } },
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) =>
              new ApiRequestError(errorRes.status, "annict exchange failed"),
          }),
        },
      )
      .catch((error: unknown) => {
        if (error instanceof ApiRequestError) {
          return null;
        }
        throw error;
      });
    if (!res) {
      return finish({ status: "error", reason: "exchange_failed" });
    }

    const data = await res.json();
    if (!("accessToken" in data)) {
      return finish({ status: "error", reason: "exchange_failed" });
    }
    await annictTokenStorage.set(data.accessToken);

    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ANNICT_CONNECTION_QUERY_KEY,
      }),
      queryClient.invalidateQueries({ queryKey: workRatingQueries.all }),
      queryClient.invalidateQueries({ queryKey: ACHIEVEMENTS_QUERY_KEY }),
      refetchWorksAfterAnnictConnect(queryClient),
    ]);

    return finish({ status: "success" });
  } catch {
    return finish({ status: "error", reason: "unexpected" });
  } finally {
    inFlightRef.current = false;
    setIsConnecting(false);
  }
}

export function useAnnictConnect() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const [isConnecting, setIsConnecting] = useState(false);
  const inFlightRef = useRef(false);

  const connect = (options?: AnnictConnectOptions) =>
    runNativeAnnictConnect({
      options,
      userId,
      inFlightRef,
      setIsConnecting,
      queryClient,
    });

  const disconnect = async () => {
    await annictTokenStorage.remove();
    queryClient.removeQueries({ queryKey: WATCH_HISTORY_QUERY_KEY });
    queryClient.removeQueries({ queryKey: workQueries.detail.all });
    queryClient.removeQueries({ queryKey: workRatingQueries.all });
    queryClient.removeQueries({ queryKey: ACHIEVEMENTS_QUERY_KEY });
    await queryClient.invalidateQueries({
      queryKey: ANNICT_CONNECTION_QUERY_KEY,
    });
  };

  return { connect, disconnect, isConnecting };
}
