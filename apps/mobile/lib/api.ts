import { hc } from "hono/client";
import type { Hono } from "hono";
import type { BlankEnv } from "hono/types";
import type { rpcSchema } from "@animeishi/api-contract/rpc";
import { getClerkInstance } from "@clerk/expo";
import i18next from "i18next";
import { apiUrl } from "@/lib/apiUrl";
import {
  ApiRequestError,
  readApiErrorCode,
  readRetryAfterSeconds,
} from "@/lib/apiError";
import { apiErrorMessage } from "@/lib/apiErrorMessages";
import { buildAnnictAuthHeader } from "@/features/annict/buildAnnictAuthHeader";
import type { TranslationKey } from "@/lib/i18n/keys";

type RpcSchema = typeof rpcSchema;
type AppType = Hono<BlankEnv, RpcSchema>;

export const apiClient = hc<AppType>(apiUrl);

export type ApiFetchOptions = {
  annict?: boolean;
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

export function apiFetch(options: ApiFetchOptions): typeof fetch {
  const { annict = false } = options;
  return async (input, init) => {
    const token = await clerkSessionToken();
    if (!token)
      throw new Error(i18next.t("認証トークンが取得できませんでした"));
    // hono client は URL 文字列 + init.headers で呼ぶが、Request をそのまま
    // 渡す呼び方でも元のヘッダを保持する（fetch と同じく init.headers が優先）。
    const headers = new Headers(
      init?.headers ??
        (typeof input === "object" && "headers" in input
          ? input.headers
          : undefined),
    );
    headers.set("Authorization", `Bearer ${token}`);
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
