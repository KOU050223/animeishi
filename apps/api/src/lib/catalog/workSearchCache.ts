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

// state キー（省略可能を含む）が null 以外を取りうるなら true。
type OwnViewerState<T> = "state" extends keyof T
  ? [Exclude<T["state" & keyof T], undefined>] extends [null]
    ? false
    : true
  : false;

// 視聴状態をどこかに含みうるなら true（union は true | false になりうる）。
type HasViewerState<T> = T extends readonly (infer U)[]
  ? HasViewerState<U>
  : T extends object
    ? true extends OwnViewerState<T>
      ? true
      : true extends {
            [K in Exclude<keyof T, "state">]-?: HasViewerState<T[K]>;
          }[Exclude<keyof T, "state">]
        ? true
        : false
    : false;

// Cache API は全利用者で共有されるため、利用者ごとの値（視聴状態）を持つ値は型で拒む。
type ViewerIndependent<T> = true extends HasViewerState<T> ? never : unknown;

export async function writeWorkCache<T>(
  url: string,
  value: T & ViewerIndependent<T>,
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
