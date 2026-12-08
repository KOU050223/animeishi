export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    status: number,
    message: string,
    code?: string,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * エラーレスポンスの JSON 本文から `code` を取り出す。
 * 本文が JSON でない（WAF の HTML 応答等）・`code` を含まない場合は undefined。
 * hono client の ClientResponse は DOM の Response 型とは別物なので、
 * 必要な `json()` だけを持つ構造型で受ける。
 */
export async function readApiErrorCode(res: {
  json(): Promise<unknown>;
}): Promise<string | undefined> {
  const body = (await res.json().catch(() => null)) as {
    code?: unknown;
  } | null;
  return typeof body?.code === "string" ? body.code : undefined;
}

export function readRetryAfterSeconds(res: {
  headers: { get(name: string): string | null };
}): number | undefined {
  const value = res.headers.get("Retry-After");
  if (value === null) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds : undefined;
}
