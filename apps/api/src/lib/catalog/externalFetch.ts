export async function safeFetch(
  fetchImpl: typeof fetch,
  input: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(input, { ...init, signal: controller.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 呼び出し回数が limit に達したら、それ以降は送らずに失敗させる fetch。
 * safeFetch 経由なら null として扱われ、呼び出し側のページングがそこで止まる。
 */
export function budgetedFetch(
  fetchImpl: typeof fetch,
  limit: number,
): typeof fetch {
  let remaining = limit;
  return (input, init) => {
    if (remaining <= 0) {
      return Promise.reject(new Error("external fetch budget exhausted"));
    }
    remaining--;
    return fetchImpl(input, init);
  };
}

export function pickRandomBatch<T>(
  items: readonly T[],
  limit: number,
): { picked: T[]; deferred: T[] } {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j] as T, shuffled[i] as T];
  }
  return { picked: shuffled.slice(0, limit), deferred: shuffled.slice(limit) };
}
