import { hc } from "hono/client";
import type { ClientResponse } from "hono/client";
import type { SuccessStatusCode } from "hono/utils/http-status";
import type { Hono } from "hono";
import type { BlankEnv } from "hono/types";
import type { rpcSchema } from "@animeishi/api-contract/rpc";
import { getClerkInstance } from "@clerk/expo";
import i18next from "i18next";
import { apiUrl } from "@mobile/lib/apiUrl";
import {
  ApiRequestError,
  readApiErrorCode,
  readRetryAfterSeconds,
} from "@mobile/lib/apiError";
import { apiErrorMessage } from "@mobile/lib/apiErrorMessages";
import { buildAnnictAuthHeader } from "@mobile/lib/annictToken/buildAnnictAuthHeader";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

type RpcSchema = typeof rpcSchema;
type AppType = Hono<BlankEnv, RpcSchema>;

export const apiClient = hc<AppType>(apiUrl);

export type ApiFetchOptions = {
  annict?: boolean;
  /** 未ログインでも Authorization を付けずに呼ぶ（公開エンドポイント用） */
  allowGuest?: boolean;
} & (
  | {
      errorMessage: TranslationKey;
      onHttpError?: undefined;
    }
  | {
      errorMessage?: undefined;
      onHttpError: (res: Response) => Promise<Error>;
    }
);

/**
 * セッションの Clerk JWT を React の外から取得する。
 * getClerkInstance は native ではシングルトンの Clerk インスタンス、
 * web では window.Clerk を返す（初期化前は undefined になり得る）。
 * publishableKey を渡すのは、ClerkProvider のマウント前に呼ばれた場合でも
 * native でインスタンスを初期化できるようにするため。
 */
export async function clerkSessionToken(): Promise<string | null> {
  const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const clerk = getClerkInstance(publishableKey ? { publishableKey } : {});
  return (await clerk?.session?.getToken()) ?? null;
}

type OkJson<R> =
  R extends ClientResponse<infer T, infer U, "json">
    ? U extends SuccessStatusCode
      ? T
      : never
    : never;

/**
 * apiFetch を通した呼び出しの JSON 本文を、成功ステータスの型だけで読む。
 * apiFetch は ok でない応答を例外にするため、ここに届くのは成功応答だけ。
 */
export function readOkJson<R extends ClientResponse<unknown, number, "json">>(
  res: R,
): Promise<OkJson<R>> {
  return res.json() as Promise<OkJson<R>>;
}

export function apiFetch(options: ApiFetchOptions): typeof fetch {
  const { annict = false, allowGuest = false } = options;
  return async (input, init) => {
    const token = await clerkSessionToken();
    // サインアウト直後などの 401 相当。素の Error だと観測側の 4xx 除外を
    // すり抜けるため、HTTP エラーと同じ型で投げる。
    if (!token && !allowGuest) {
      throw new ApiRequestError(
        401,
        i18next.t("認証トークンが取得できませんでした"),
        "missing_session_token",
      );
    }
    // hono client は URL 文字列 + init.headers で呼ぶが、Request をそのまま
    // 渡す呼び方でも元のヘッダを保持する（fetch と同じく init.headers が優先）。
    const headers = new Headers(
      init?.headers ??
        (typeof input === "object" && "headers" in input
          ? input.headers
          : undefined),
    );
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (annict) {
      const annictHeader = await buildAnnictAuthHeader();
      for (const [key, value] of Object.entries(annictHeader)) {
        headers.set(key, value);
      }
    }
    const res = await fetch(input, { ...init, headers });
    if (!res.ok) {
      if (options.onHttpError) throw await options.onHttpError(res);
      const code = await readApiErrorCode(res);
      throw new ApiRequestError(
        res.status,
        apiErrorMessage(code) ?? i18next.t(options.errorMessage),
        code,
        readRetryAfterSeconds(res),
      );
    }
    return res;
  };
}
