// Annict の画像 URL は API 利用規約 第 10 条の「再配布」禁止に当たりやすいため
// R2 には保存せず（issue #559 案 B / #636）、実体が画像として取得できたときだけ
// 302 で元 URL へ誘導する。

import type { DrizzleDb } from "@/db/client";
import { worksRepository } from "@/features/works/repository";
import {
  fetchFollowingRedirects,
  isPublicImageUrl,
  readBodyWithLimit,
} from "@/lib/http";
import {
  IMAGE_FALLBACK_NONE_RESOLVE_AFTER_MS,
  IMAGE_SOURCE_BLOCKED,
  isSnsImageUrl,
  resolveImagesForWorks,
} from "./imageFallback";

export const WORK_IMAGE_FAILURE_COOLDOWN_MS = 6 * 60 * 60 * 1000;

const ANNICT_URL_REVERIFY_AFTER_MS = 24 * 60 * 60 * 1000;

const IMAGE_FETCH_TIMEOUT_MS = 8000;
const IMAGE_FETCH_MAX_REDIRECTS = 3;
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const HIT_CACHE_CONTROL =
  "public, max-age=86400, stale-while-revalidate=604800";
// MAL 由来（image_source='mal'）の画像は、MAL API 規約 3(e) の削除依頼から
// 24 時間以内に消す必要がある（issue #241）。削除スクリプトは R2 と DB しか
// 消せず、前段の Cache API やクライアントのキャッシュは期限切れを待つしかない
// ため、max-age と stale-while-revalidate の合計を 12 時間に抑える。
const MAL_HIT_CACHE_CONTROL =
  "public, max-age=21600, stale-while-revalidate=21600";
const MISS_CACHE_CONTROL = "public, max-age=300";

// SVG はスクリプトを含み得るため対象外（same-origin 配信で XSS 化しうる）。
const CONTENT_TYPE_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const WORK_IMAGE_PATH_PREFIX = "/images/works/";

const WORK_IMAGE_KEY_PATTERN =
  /^works\/\d+\/[0-9a-f]+\.(?:jpe?g|png|webp|gif)$/i;

export function workImageSourceCandidates(row: {
  imageUrl: string | null | undefined;
  resolvedImageUrl: string | null | undefined;
}): string[] {
  const candidates: string[] = [];
  const push = (url: string | null | undefined) => {
    const trimmed = url?.trim().replace(/&amp;/g, "&");
    if (!trimmed || isSnsImageUrl(trimmed) || !isPublicImageUrl(trimmed))
      return;
    if (!candidates.includes(trimmed)) candidates.push(trimmed);
  };
  push(row.resolvedImageUrl);
  push(row.imageUrl);
  if (row.imageUrl && /^http:/i.test(row.imageUrl.trim())) {
    push(row.imageUrl.trim().replace(/^http:/i, "https:"));
  }
  return candidates;
}

function sourceUrlHash(url: string): string {
  const input = stableUrlForHash(url);
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * ハッシュ入力の正規化。署名付き URL（Kitsu の Backblaze B2 が返す
 * ?X-Amz-... 付きのもの）は再発行のたびにクエリが変わるため、署名パラメータを
 * 除いてからハッシュする。除かないと取り込み済みでも「取り込み元が変わった」
 * と毎回誤判定され、表示のたびに取り直しが走る。
 */
function stableUrlForHash(url: string): string {
  const unescaped = url.replace(/&amp;/g, "&");
  try {
    const parsed = new URL(unescaped);
    // URLSearchParams.keys() は生きたイテレータなので、消しながら回すと
    // 次のキーを飛ばしうる。先に配列化してから削除する。
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (/^x-amz-/i.test(key)) parsed.searchParams.delete(key);
    }
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return unescaped;
  }
}

function workImageKeyPrefix(annictWorkId: number, sourceUrl: string): string {
  return `works/${annictWorkId}/${sourceUrlHash(sourceUrl)}`;
}

export function workImageKey(
  annictWorkId: number,
  sourceUrl: string,
  ext: string,
): string {
  return `${workImageKeyPrefix(annictWorkId, sourceUrl)}.${ext}`;
}

function isOwnWorkImageKey(annictWorkId: number, key: string): boolean {
  return (
    WORK_IMAGE_KEY_PATTERN.test(key) && key.startsWith(`works/${annictWorkId}/`)
  );
}

export function workImageUrl(
  requestUrl: string,
  annictWorkId: number | null | undefined,
): string | null {
  if (annictWorkId == null || !Number.isSafeInteger(annictWorkId)) return null;
  try {
    const url = new URL(requestUrl);
    url.pathname = `${WORK_IMAGE_PATH_PREFIX}${annictWorkId}`;
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

type FetchedImage = { data: ArrayBuffer; contentType: string; ext: string };

async function fetchWorkImage(
  url: string,
  fetchImpl: typeof fetch,
): Promise<FetchedImage | null> {
  if (!isPublicImageUrl(url)) return null;
  let followed;
  try {
    followed = await fetchFollowingRedirects(url, {
      timeoutMs: IMAGE_FETCH_TIMEOUT_MS,
      maxRedirects: IMAGE_FETCH_MAX_REDIRECTS,
      isAllowed: isPublicImageUrl,
      fetchImpl,
    });
  } catch {
    return null;
  }
  if (followed.kind !== "final") return null;
  const res = followed.response;
  if (!res.ok) return null;
  const contentType =
    res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  const ext = CONTENT_TYPE_TO_EXT[contentType];
  if (!ext) return null;
  const declaredLength = Number(res.headers.get("content-length") ?? 0);
  if (declaredLength > IMAGE_MAX_BYTES) return null;
  const read = await readBodyWithLimit(res.body, IMAGE_MAX_BYTES);
  if (!read.ok) return null;
  return { data: read.data, contentType, ext };
}

function imageResponse(
  body: ReadableStream | ArrayBuffer,
  contentType: string,
  options: { etag?: string | undefined; fromMal: boolean },
): Response {
  const headers = new Headers();
  headers.set("content-type", contentType);
  if (options.etag) headers.set("etag", options.etag);
  headers.set(
    "cache-control",
    options.fromMal ? MAL_HIT_CACHE_CONTROL : HIT_CACHE_CONTROL,
  );
  headers.set("x-content-type-options", "nosniff");
  return new Response(body, { headers });
}

function notFound(): Response {
  return new Response(
    JSON.stringify({ error: "Not found", code: "not_found" }),
    {
      status: 404,
      headers: {
        "content-type": "application/json",
        "cache-control": MISS_CACHE_CONTROL,
      },
    },
  );
}

function redirectToSource(url: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      location: url,
      "cache-control": "public, max-age=300",
    },
  });
}

export async function serveWorkImage(
  db: DrizzleDb,
  bucket: R2Bucket,
  annictWorkId: number,
  options: {
    now?: Date;
    fetchImpl?: typeof fetch;
    malClientId?: string | undefined;
  } = {},
): Promise<Response> {
  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const repo = worksRepository(db);

  const row = await repo.getAnnictWorkById(annictWorkId);
  if (!row) return notFound();

  const blocked = row.imageSource === IMAGE_SOURCE_BLOCKED;
  const candidates = workImageSourceCandidates({
    imageUrl: row.imageUrl,
    resolvedImageUrl: blocked ? null : row.resolvedImageUrl,
  });
  const resolvedCandidates = workImageSourceCandidates({
    imageUrl: null,
    resolvedImageUrl: blocked ? null : row.resolvedImageUrl,
  });
  const allAnnictCandidates = workImageSourceCandidates({
    imageUrl: row.imageUrl,
    resolvedImageUrl: null,
  });
  const annictCandidates = allAnnictCandidates.filter(
    (url) => !resolvedCandidates.includes(url),
  );
  const inCooldown =
    row.imageR2AttemptedAt != null &&
    now.getTime() - row.imageR2AttemptedAt.getTime() <
      WORK_IMAGE_FAILURE_COOLDOWN_MS;

  const ownKey =
    row.imageR2Key && isOwnWorkImageKey(annictWorkId, row.imageR2Key)
      ? row.imageR2Key
      : null;
  const stored = ownKey ? await bucket.get(ownKey) : null;
  const storedFromFallback =
    ownKey != null &&
    (stored?.customMetadata?.source === "kitsu" ||
      stored?.customMetadata?.source === "mal" ||
      (resolvedCandidates.some((url) =>
        ownKey.startsWith(`${workImageKeyPrefix(annictWorkId, url)}.`),
      ) &&
        !allAnnictCandidates.some((url) =>
          ownKey.startsWith(`${workImageKeyPrefix(annictWorkId, url)}.`),
        )));
  const storedResponse = () =>
    stored
      ? imageResponse(
          stored.body,
          stored.httpMetadata?.contentType ?? "application/octet-stream",
          { etag: stored.httpEtag, fromMal: row.imageSource === "mal" },
        )
      : notFound();
  const keyMatchesCandidate =
    ownKey != null &&
    candidates.some((url) =>
      ownKey.startsWith(`${workImageKeyPrefix(annictWorkId, url)}.`),
    );
  const storedServable = !blocked && storedFromFallback;
  if (stored && ownKey && storedServable) {
    const isFresh = candidates.length === 0 || keyMatchesCandidate;
    if (isFresh || inCooldown) return storedResponse();
  }

  const verifiedAnnictUrl =
    ownKey != null
      ? annictCandidates.find((url) =>
          ownKey.startsWith(`${workImageKeyPrefix(annictWorkId, url)}.`),
        )
      : undefined;
  const annictVerifyStale =
    row.imageR2AttemptedAt == null ||
    now.getTime() - row.imageR2AttemptedAt.getTime() >=
      ANNICT_URL_REVERIFY_AFTER_MS;
  const resolvedUpdatedAfterVerify =
    row.resolvedAt != null &&
    row.imageR2AttemptedAt != null &&
    row.resolvedAt.getTime() > row.imageR2AttemptedAt.getTime();
  if (
    verifiedAnnictUrl &&
    !annictVerifyStale &&
    !(resolvedUpdatedAfterVerify && resolvedCandidates.length > 0)
  ) {
    return redirectToSource(verifiedAnnictUrl);
  }

  if (
    inCooldown &&
    ((!stored && !ownKey) || (stored != null && !storedServable))
  ) {
    return notFound();
  }

  const tried = new Set<string>();
  const tryCandidates = async (urls: string[]) => {
    for (const url of urls) {
      if (tried.has(url)) continue;
      tried.add(url);
      const image = await fetchWorkImage(url, fetchImpl);
      if (image) return { url, image };
    }
    return null;
  };

  let hit = await tryCandidates(resolvedCandidates);

  // Kitsu の新しい作品は 15 分で失効する署名付き URL を resolvedImageUrl
  // に持つため、解決済みでも URL が死んでいる作品がある。
  const noneResolutionStale =
    row.imageSource === "none" &&
    (row.resolvedAt == null ||
      now.getTime() - row.resolvedAt.getTime() >=
        IMAGE_FALLBACK_NONE_RESOLVE_AFTER_MS ||
      (row.malSearchAttemptedAt != null &&
        row.malSearchAttemptedAt.getTime() > row.resolvedAt.getTime()));
  let resolvedSource = row.imageSource;
  if (
    !hit &&
    !blocked &&
    (row.malAnimeId != null || row.kitsuAnimeId != null) &&
    (row.imageSource !== "none" || noneResolutionStale)
  ) {
    const [resolved] = await resolveImagesForWorks(
      [
        {
          annictWorkId,
          malAnimeId: row.malAnimeId,
          kitsuAnimeId: row.kitsuAnimeId,
        },
      ],
      fetchImpl,
      { malClientId: options.malClientId },
    );
    if (resolved && resolved.kind !== "unknown") {
      const resolvedImageUrl =
        resolved.kind === "hit" ? resolved.resolvedImageUrl : null;
      const imageSource =
        resolved.kind === "hit" ? resolved.imageSource : ("none" as const);
      await repo.updateResolvedImage(annictWorkId, {
        resolvedImageUrl,
        imageSource,
        resolvedAt: now,
      });
      resolvedSource = imageSource;
      if (resolved.kind === "hit") {
        hit = await tryCandidates(
          workImageSourceCandidates({
            imageUrl: null,
            resolvedImageUrl: resolved.resolvedImageUrl,
          }),
        );
      }
    }
  }

  if (!hit && stored && storedServable) {
    await repo.markImageR2Attempted(annictWorkId, now);
    return storedResponse();
  }
  if (!hit && verifiedAnnictUrl && !annictVerifyStale) {
    await repo.markImageR2Attempted(annictWorkId, now);
    return redirectToSource(verifiedAnnictUrl);
  }
  if (!hit) hit = await tryCandidates(annictCandidates);

  if (hit && annictCandidates.includes(hit.url)) {
    await repo.linkImageR2Key(
      annictWorkId,
      workImageKey(annictWorkId, hit.url, hit.image.ext),
      now,
      resolvedSource ?? null,
    );
    return redirectToSource(hit.url);
  }

  if (!hit) {
    if (stored && !storedServable) {
      if (verifiedAnnictUrl != null) {
        await repo.updateImageR2Key(annictWorkId, null, now);
      } else {
        await repo.markImageR2Attempted(annictWorkId, now);
      }
      return notFound();
    }
    if (stored && storedServable) {
      await repo.markImageR2Attempted(annictWorkId, now);
      return storedResponse();
    }
    if (row.imageR2Key) {
      await repo.updateImageR2Key(annictWorkId, null, now);
    } else {
      await repo.markImageR2Attempted(annictWorkId, now);
    }
    return notFound();
  }

  const key = workImageKey(annictWorkId, hit.url, hit.image.ext);
  await bucket.put(key, hit.image.data, {
    httpMetadata: { contentType: hit.image.contentType },
    customMetadata:
      resolvedSource === "mal" || resolvedSource === "kitsu"
        ? { source: resolvedSource }
        : {},
  });
  const linked = await repo.linkImageR2Key(
    annictWorkId,
    key,
    now,
    resolvedSource ?? null,
  );
  if (!linked) {
    await bucket.delete(key).catch(() => {});
    return notFound();
  }
  if (ownKey && ownKey !== key && storedServable) {
    await bucket.delete(ownKey).catch(() => {});
  }
  return imageResponse(hit.image.data, hit.image.contentType, {
    fromMal: resolvedSource === "mal",
  });
}
