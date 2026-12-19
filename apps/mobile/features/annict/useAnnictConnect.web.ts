import { useRef, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { flushSentry } from "@mobile/lib/observability";
import { apiClient, apiFetch, clerkSessionToken } from "@mobile/lib/api";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useAuth } from "@clerk/expo";
import {
  normalizeAnnictFunnelSurface,
  type AnnictFunnelSurface,
} from "@animeishi/observability";
import {
  buildAnnictStubCallbackUrl,
  buildAuthorizeUrl,
  encodeWebOAuthState,
  isAnnictE2eStub,
  parseAuthCallback,
} from "./oauth";
import { ANNICT_CONNECTION_QUERY_KEY } from "./connectionKey";
import { flushAnnictFunnel, trackAnnictFunnel } from "./funnel";
import { WATCH_HISTORY_QUERY_KEY } from "@mobile/features/watch-history/watchHistoryKey";
import type {
  AnnictConnectOptions,
  AnnictConnectResult,
  UseAnnictConnect,
} from "./useAnnictConnect";
import { ACHIEVEMENTS_QUERY_KEY } from "@mobile/lib/queries/achievements";
import { workQueries } from "@mobile/lib/queries/works";
import { workRatingQueries } from "@mobile/lib/queries/workRatings";

function getAnnictClientId(): string {
  return process.env.EXPO_PUBLIC_ANNICT_CLIENT_ID ?? "";
}

export const ANNICT_STATE_STORAGE_KEY = "annict_oauth_state";

export const ANNICT_FUNNEL_SURFACE_STORAGE_KEY = "annict_funnel_surface";

export function getWebRedirectUri(): string {
  const configured = process.env.EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI?.trim();
  if (configured) return configured;
  return `${window.location.origin}/annict`;
}

export async function exchangeAnnictWebCallback(
  callbackUrl: string,
  getClerkToken: () => Promise<string | null>,
  meta?: { getUserId?: () => string | null | undefined },
): Promise<AnnictConnectResult> {
  let expectedState: string | null = null;
  let surface: AnnictFunnelSurface | undefined;
  try {
    expectedState = window.sessionStorage.getItem(ANNICT_STATE_STORAGE_KEY);
    window.sessionStorage.removeItem(ANNICT_STATE_STORAGE_KEY);
    surface = normalizeAnnictFunnelSurface(
      window.sessionStorage.getItem(ANNICT_FUNNEL_SURFACE_STORAGE_KEY),
    );
    window.sessionStorage.removeItem(ANNICT_FUNNEL_SURFACE_STORAGE_KEY);
  } catch {
    expectedState = null;
  }

  const finish = (result: AnnictConnectResult): AnnictConnectResult => {
    trackAnnictFunnel({
      step: "oauth_result",
      surface,
      userId: meta?.getUserId?.(),
      result: result.status,
      reason: result.status === "error" ? result.reason : undefined,
    });
    return result;
  };

  if (!expectedState) {
    return finish({ status: "error", reason: "state_mismatch" });
  }

  const parsed = parseAuthCallback(callbackUrl, expectedState);
  if (!parsed.ok) {
    return finish({ status: "error", reason: parsed.error });
  }

  const clerkToken = await getClerkToken();
  if (!clerkToken) {
    return finish({ status: "error", reason: "unauthorized" });
  }

  try {
    await apiClient.me.annict.exchange.web.$post(
      {
        json: {
          code: parsed.code,
          redirectUri: getWebRedirectUri(),
        },
      },
      {
        fetch: apiFetch({
          onHttpError: async (errorRes) =>
            new ApiRequestError(errorRes.status, "annict exchange failed"),
        }),
      },
    );
    return finish({ status: "success" });
  } catch (error) {
    if (error instanceof ApiRequestError) {
      return finish({ status: "error", reason: "exchange_failed" });
    }
    return finish({ status: "error", reason: "unexpected" });
  }
}

// try/finally を含むため React Compiler が最適化できず、フック内に置くと
// 自動メモ化が効かなくなる。モジュール関数として切り出す（features/auth/useSignOut.ts と同じ形）。
async function runWebAnnictConnect({
  options,
  userId,
  inFlightRef,
  setIsConnecting,
}: {
  options?: AnnictConnectOptions | undefined;
  userId: string | null | undefined;
  inFlightRef: { current: boolean };
  setIsConnecting: (connecting: boolean) => void;
}): Promise<AnnictConnectResult> {
  const fail = (reason: string): AnnictConnectResult => {
    trackAnnictFunnel({
      step: "oauth_result",
      surface: options?.surface,
      userId,
      result: "error",
      reason,
    });
    return { status: "error", reason };
  };

  const clientId = getAnnictClientId();
  if (!clientId) {
    return fail("not_configured");
  }
  if (inFlightRef.current) {
    return { status: "cancelled" };
  }
  inFlightRef.current = true;

  setIsConnecting(true);
  let didNavigate = false;
  try {
    const redirectUri = getWebRedirectUri();
    const state = encodeWebOAuthState(
      window.location.origin,
      crypto.randomUUID(),
    );
    try {
      window.sessionStorage.setItem(ANNICT_STATE_STORAGE_KEY, state);
    } catch {
      return fail("storage_unavailable");
    }
    try {
      window.sessionStorage.removeItem(ANNICT_FUNNEL_SURFACE_STORAGE_KEY);
      if (options?.surface) {
        window.sessionStorage.setItem(
          ANNICT_FUNNEL_SURFACE_STORAGE_KEY,
          options.surface,
        );
      }
    } catch {}

    const authorizeUrl = buildAuthorizeUrl({
      clientId,
      redirectUri,
      state,
    });

    // 計測イベントは SDK のキューに溜まり一定間隔で送信されるため、遷移前に
    // flush しないと直前の cta_tap / prompt_view が消失する（issue #64）。
    // flush は timeout を取れないため、遷移を阻害しないようこちらで
    // 時間上限を設ける。Sentry 側も送信待ちのエラーを流しておく。
    try {
      await Promise.race([
        Promise.all([flushAnnictFunnel(), flushSentry()]),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
    } catch {}
    window.location.href = isAnnictE2eStub()
      ? buildAnnictStubCallbackUrl(redirectUri, state)
      : authorizeUrl;
    didNavigate = true;
    return { status: "success" };
  } catch {
    return fail("unexpected");
  } finally {
    if (!didNavigate) {
      inFlightRef.current = false;
      setIsConnecting(false);
    }
  }
}

async function runWebAnnictDisconnect(queryClient: QueryClient): Promise<void> {
  try {
    const clerkToken = await clerkSessionToken();
    if (clerkToken) {
      await apiClient.me.annict.disconnect
        .$post(undefined, {
          fetch: apiFetch({
            onHttpError: async (errorRes) =>
              new ApiRequestError(errorRes.status, "annict disconnect failed"),
          }),
        })
        .catch((error: unknown) => {
          if (!(error instanceof ApiRequestError)) throw error;
        });
    }
  } finally {
    queryClient.removeQueries({ queryKey: WATCH_HISTORY_QUERY_KEY });
    queryClient.removeQueries({ queryKey: workQueries.detail.all });
    queryClient.removeQueries({ queryKey: workRatingQueries.all });
    queryClient.removeQueries({ queryKey: ACHIEVEMENTS_QUERY_KEY });
    await queryClient.invalidateQueries({
      queryKey: ANNICT_CONNECTION_QUERY_KEY,
    });
  }
}

export function useAnnictConnect(): UseAnnictConnect {
  const queryClient = useQueryClient();
  const { userId } = useAuth();
  const [isConnecting, setIsConnecting] = useState(false);
  const inFlightRef = useRef(false);
  const connect = (options?: AnnictConnectOptions) =>
    runWebAnnictConnect({ options, userId, inFlightRef, setIsConnecting });

  const disconnect = () => runWebAnnictDisconnect(queryClient);

  return { connect, disconnect, isConnecting };
}
