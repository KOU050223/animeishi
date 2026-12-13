import { Hono } from "hono";
import { WORK_IMAGE_MAX_RETRY_ATTEMPT } from "@animeishi/shared";
import { createDb } from "@api/db/client";
import { serveWorkImage } from "@api/lib/catalog/workImage";

export const images = new Hono<{
  Bindings: {
    AVATARS: R2Bucket;
    DB: D1Database;
    MAL_CLIENT_ID?: string;
    IMAGE_RETRY_RATE_LIMITER?: RateLimit;
  };
}>().get("/works/:annictWorkId{[0-9]+}", async (c) => {
  const annictWorkId = Number(c.req.param("annictWorkId"));
  if (!Number.isSafeInteger(annictWorkId)) {
    return c.json({ error: "Not found", code: "not_found" }, 404);
  }

  const cacheUrl = new URL(c.req.path, c.req.url);
  cacheUrl.searchParams.set("image-policy", "2");
  const cacheKey = new Request(cacheUrl.toString());
  const cache = defaultCache();
  const rParam = c.req.query("r");
  const retry = isRetryAttempt(rParam);
  const gate: RetryGate = retry
    ? await retryGate(
        c.env.IMAGE_RETRY_RATE_LIMITER,
        c.req.header("CF-Connecting-IP"),
      )
    : "bypass";
  const cached =
    retry && gate === "bypass"
      ? undefined
      : await cache?.match(cacheKey).catch(() => undefined);
  if (!cached && gate === "deny") {
    c.header("Cache-Control", "no-store");
    c.header("Retry-After", "60");
    return c.json({ error: "Too many requests", code: "rate_limited" }, 429);
  }
  // キャッシュ由来の Response はヘッダが immutable なことがあり、後段の
  // CORS ミドルウェアがヘッダを足せなくなるので作り直して返す。
  if (cached) {
    const hit = new Response(cached.body, cached);
    hit.headers.delete("cache-tag");
    if (rParam !== undefined) hit.headers.set("cache-control", "no-store");
    return hit;
  }

  const res = await serveWorkImage(
    createDb(c.env.DB),
    c.env.AVATARS,
    annictWorkId,
    { malClientId: c.env.MAL_CLIENT_ID },
  );
  if (
    cache &&
    (res.status === 200 || res.status === 302 || res.status === 404)
  ) {
    // Cache API のエントリは caches.default.delete() だと実行した DC しか
    // 消えない。グローバルに消す手段として公式に挙げられているのは
    // Purge Everything とタグ指定で、削除スクリプトは work-image-<id> の
    // タグで消す（issue #244）。
    const stored = new Response(res.clone().body, res);
    stored.headers.set("cache-tag", `work-image-${annictWorkId}`);
    const put = cache.put(cacheKey, stored).catch(() => {});
    // テスト等で executionCtx が無い環境では投げるので、その場合は待つ。
    try {
      c.executionCtx.waitUntil(put);
    } catch {
      await put;
    }
  }
  if (rParam !== undefined) res.headers.set("cache-control", "no-store");
  return res;
});

function isRetryAttempt(r: string | undefined): boolean {
  if (r === undefined || !/^[0-9]+$/.test(r)) return false;
  const attempt = Number(r);
  return attempt >= 1 && attempt <= WORK_IMAGE_MAX_RETRY_ATTEMPT;
}

type RetryGate = "bypass" | "deny" | "degraded";

async function retryGate(
  limiter: RateLimit | undefined,
  ip: string | undefined,
): Promise<RetryGate> {
  if (!limiter) return "bypass";
  const result = await limiter
    .limit({ key: `ip:${ip ?? "unknown"}` })
    .catch(() => null);
  if (result === null) return "degraded";
  return result.success ? "bypass" : "deny";
}

function defaultCache(): Cache | null {
  try {
    const storage = caches as CacheStorage & { default?: Cache };
    return storage.default ?? null;
  } catch {
    return null;
  }
}
