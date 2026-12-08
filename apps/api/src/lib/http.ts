const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export function isPublicImageUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host.includes(".") ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".home") ||
    host.endsWith(".corp") ||
    /^[0-9a-f.:x]+$/.test(host.replace(/^\[|\]$/g, ""))
  ) {
    return false;
  }
  if (parsed.port && parsed.port !== "443") {
    return false;
  }
  return true;
}

export type RedirectFollowResult =
  | { kind: "final"; response: Response }
  | {
      kind: "failed";
      reason:
        | "fetch_error"
        | "blocked"
        | "missing_location"
        | "too_many_redirects";
    };

export async function fetchFollowingRedirects(
  initialUrl: string,
  options: {
    timeoutMs: number;
    maxRedirects: number;
    isAllowed: (url: string) => boolean | Promise<boolean>;
    fetchImpl?: typeof fetch;
  },
): Promise<RedirectFollowResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let target = initialUrl;
  for (let hop = 0; hop <= options.maxRedirects; hop++) {
    let res: Response;
    try {
      res = await fetchImpl(target, {
        signal: AbortSignal.timeout(options.timeoutMs),
        redirect: "manual",
      });
    } catch {
      return { kind: "failed", reason: "fetch_error" };
    }
    if (!REDIRECT_STATUSES.has(res.status)) {
      return { kind: "final", response: res };
    }
    const location = res.headers.get("location");
    if (!location) {
      return { kind: "failed", reason: "missing_location" };
    }
    let next: URL;
    try {
      next = new URL(location, target);
    } catch {
      return { kind: "failed", reason: "missing_location" };
    }
    if (!(await options.isAllowed(next.toString()))) {
      return { kind: "failed", reason: "blocked" };
    }
    target = next.toString();
  }
  return { kind: "failed", reason: "too_many_redirects" };
}

export async function readBodyWithLimit(
  stream: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<{ ok: true; data: ArrayBuffer } | { ok: false; tooLarge: boolean }> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (stream) {
    const reader = stream.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          return { ok: false, tooLarge: true };
        }
        chunks.push(value);
      }
    } catch {
      return { ok: false, tooLarge: false };
    } finally {
      reader.releaseLock();
    }
  }
  const data = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, data: data.buffer };
}
