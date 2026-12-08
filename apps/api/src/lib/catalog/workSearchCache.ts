type CachePayload<T> = {
  fetchedAt: number;
  value: T;
};

// Cache API のキーは Request/URL でしか指定できないため、実在しない内部オリジンの
// URL をキーにする。
export function workCacheUrl(path: string): string {
  return `https://cache.internal/annict/${path}`;
}

// Workers では caches.default が既定キャッシュ。ブラウザの DOM CacheStorage には
// default が無く、本ファイルは mobile 側の型検査（AppType 経由）でも検査対象に
// なるため、構造的に取り出す。
function defaultCache(): Cache | null {
  const storage = caches as CacheStorage & { default?: Cache };
  return storage.default ?? null;
}

export async function readWorkCache<T>(
  url: string,
  ttlMs: number,
): Promise<T | null> {
  try {
    const cache = defaultCache();
    if (!cache) return null;
    const res = await cache.match(url);
    if (!res) return null;
    const payload = await res.json<CachePayload<T>>();
    if (Date.now() - payload.fetchedAt > ttlMs) return null;
    return payload.value;
  } catch {
    return null;
  }
}

export async function writeWorkCache<T>(
  url: string,
  value: T,
  ttlMs: number,
): Promise<void> {
  try {
    const cache = defaultCache();
    if (!cache) return;
    const payload: CachePayload<T> = { fetchedAt: Date.now(), value };
    await cache.put(
      url,
      new Response(JSON.stringify(payload), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `max-age=${Math.floor(ttlMs / 1000)}`,
        },
      }),
    );
  } catch {}
}
