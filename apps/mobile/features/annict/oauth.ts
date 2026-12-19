export const ANNICT_AUTHORIZE_ENDPOINT =
  "https://api.annict.com/oauth/authorize";

// 記録ステータスの更新（updateStatus）には write が必要なため read write を要求する。
export const ANNICT_SCOPE = "read write";

export type BuildAuthorizeUrlParams = {
  clientId: string;
  redirectUri: string;
  state: string;
  scope?: string;
};

export function buildAuthorizeUrl({
  clientId,
  redirectUri,
  state,
  scope = ANNICT_SCOPE,
}: BuildAuthorizeUrlParams): string {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    scope,
    state,
  });
  return `${ANNICT_AUTHORIZE_ENDPOINT}?${params.toString()}`;
}

// E2E 用（issue #1047）。認可画面を飛ばして API のスタブが受け付ける固定コードを返す。
// 値は apps/api/src/lib/annict/client/stub.ts の ANNICT_STUB_CODE と揃える。
export const ANNICT_E2E_STUB_CODE = "e2e-annict-stub-code";

export function isAnnictE2eStub(): boolean {
  return process.env.EXPO_PUBLIC_ANNICT_E2E_STUB === "1";
}

export function buildAnnictStubCallbackUrl(
  redirectUri: string,
  state: string,
): string {
  const params = new URLSearchParams({ code: ANNICT_E2E_STUB_CODE, state });
  const separator = redirectUri.includes("?") ? "&" : "?";
  return `${redirectUri}${separator}${params.toString()}`;
}

// Annict に登録できる redirect_uri は正規の 1 URL（<正規オリジン>/annict）だけなので、
// PR プレビュー等の未登録オリジンは code/state を直接受け取れない。
// そこで state に本来の戻り先オリジンを埋め込み、正規オリジン上の /annict が
// そこへ code/state をそのまま中継する（Supabase 等の OAuth プロキシと同じ方式）。

const KNOWN_APP_HOSTS = [
  "animeishi-web-production.uozumi05.workers.dev",
  "animeishi.uomi.dev",
];

function base64UrlEncode(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string): string | null {
  try {
    const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
    return atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
}

export function encodeWebOAuthState(
  returnOrigin: string,
  random: string,
): string {
  return `${base64UrlEncode(returnOrigin)}.${random}`;
}

function decodeWebReturnOrigin(state: string): string | null {
  const sep = state.indexOf(".");
  if (sep <= 0) return null;
  const decoded = base64UrlDecode(state.slice(0, sep));
  if (!decoded) return null;
  try {
    return new URL(decoded).origin;
  } catch {
    return null;
  }
}

function allowedRelayHosts(currentHost: string): string[] {
  const hosts = [currentHost, ...KNOWN_APP_HOSTS];
  const configured = process.env.EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI?.trim();
  if (configured) {
    try {
      hosts.push(new URL(configured).hostname);
    } catch {}
  }
  return hosts;
}

function isAllowedRelayOrigin(
  targetOrigin: string,
  currentHost: string,
): boolean {
  let url: URL;
  try {
    url = new URL(targetOrigin);
  } catch {
    return false;
  }
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
    return true;
  }
  if (url.protocol !== "https:") return false;
  return allowedRelayHosts(currentHost).some(
    (host) => url.hostname === host || url.hostname.endsWith(`-${host}`),
  );
}

export function resolveAnnictRelayTarget(
  callbackUrl: string,
  currentOrigin: string,
): string | null {
  let url: URL;
  try {
    url = new URL(callbackUrl);
  } catch {
    return null;
  }
  const state = url.searchParams.get("state");
  if (!state) return null;
  const returnOrigin = decodeWebReturnOrigin(state);
  if (!returnOrigin || returnOrigin === currentOrigin) return null;

  let currentHost: string;
  try {
    currentHost = new URL(currentOrigin).hostname;
  } catch {
    return null;
  }
  if (!isAllowedRelayOrigin(returnOrigin, currentHost)) return null;

  const next = new URL("/annict", returnOrigin);
  for (const key of ["code", "state", "error", "error_description"]) {
    const value = url.searchParams.get(key);
    if (value) next.searchParams.set(key, value);
  }
  return next.toString();
}

export type AuthCallbackResult =
  | { ok: true; code: string }
  | { ok: false; error: string };

export function parseAuthCallback(
  callbackUrl: string,
  expectedState: string,
): AuthCallbackResult {
  let url: URL;
  try {
    url = new URL(callbackUrl);
  } catch {
    return { ok: false, error: "invalid_callback_url" };
  }

  const params = url.searchParams;
  const error = params.get("error");
  if (error) {
    return { ok: false, error };
  }

  const returnedState = params.get("state");
  if (!returnedState || returnedState !== expectedState) {
    return { ok: false, error: "state_mismatch" };
  }

  const code = params.get("code");
  if (!code) {
    return { ok: false, error: "missing_code" };
  }

  return { ok: true, code };
}
