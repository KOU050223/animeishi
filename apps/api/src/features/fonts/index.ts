import { Hono } from "hono";
import { ALLOWED_MEISHI_FONT_FILES } from "@animeishi/shared";

const FONT_CACHE_CONTROL = "public, max-age=31536000, immutable";

export const fonts = new Hono<{
  Bindings: {
    AVATARS: R2Bucket;
  };
}>().get("/:filename", async (c) => {
  const filename = c.req.param("filename");
  const entry = ALLOWED_MEISHI_FONT_FILES.get(filename);
  if (!entry) {
    return c.json({ error: "Not found", code: "not_found" }, 404);
  }

  const cacheUrl = new URL(c.req.path, c.req.url);
  const cacheKey = new Request(cacheUrl.toString());
  const cache = defaultCache();
  const cached = await cache?.match(cacheKey).catch(() => undefined);
  if (cached) {
    // キャッシュ由来の Response はヘッダが immutable なことがあり、後段の
    // CORS ミドルウェアがヘッダを足せなくなるので作り直して返す。
    return new Response(cached.body, cached);
  }

  const object = await c.env.AVATARS.get(entry.r2Key);
  if (!object) {
    c.header("Cache-Control", "no-store");
    return c.json({ error: "Not found", code: "not_found" }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.has("content-type")) {
    headers.set("content-type", entry.contentType);
  }
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", FONT_CACHE_CONTROL);
  headers.set("content-length", String(object.size));

  const res = new Response(object.body, { headers });
  if (cache) {
    const put = cache.put(cacheKey, res.clone()).catch(() => {});
    // テスト等で executionCtx が無い環境では投げるので、その場合は待つ。
    try {
      c.executionCtx.waitUntil(put);
    } catch {
      await put;
    }
  }
  return res;
});

function defaultCache(): Cache | null {
  try {
    const storage = caches as CacheStorage & { default?: Cache };
    return storage.default ?? null;
  } catch {
    return null;
  }
}
