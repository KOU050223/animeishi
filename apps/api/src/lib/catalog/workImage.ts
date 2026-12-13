// Annict の画像 URL は API 利用規約 第 10 条の「再配布」禁止に当たりやすいため
// R2 には保存せず（issue #559 案 B / #636）、実体が画像として取得できたときだけ
// 302 で元 URL へ誘導する。

import type { DrizzleDb } from "@api/db/client";
import { worksRepository } from "@api/features/works/repository";
import {
  fetchFollowingRedirects,
  isPublicImageUrl,
  readBodyWithLimit,
} from "@api/lib/http";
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

type WorkImageRow = NonNullable<
  Awaited<ReturnType<ReturnType<typeof worksRepository>["getAnnictWorkById"]>>
>;

type FetchedCandidate = { url: string; image: FetchedImage };

type WorkImageSource = WorkImageRow["imageSource"];

/** 1 作品の画像まわりの状態。 */
type WorkImageState = {
  annictWorkId: number;
  row: WorkImageRow;
  now: Date;
  blocked: boolean;
  candidates: string[];
  resolvedCandidates: string[];
  allAnnictCandidates: string[];
  annictCandidates: string[];
  inCooldown: boolean;
  ownKey: string | null;
  stored: R2ObjectBody | null;
  storedServable: boolean;
  keyMatchesCandidate: boolean;
  /** R2 のキーが Annict 画像のもの（規約変更前に取り込んだ、配信してはいけないコピー）。 */
  ownKeyIsAnnictCopy: boolean;
  /** 到達を確認済みで、いまも Annict の候補にある URL。 */
  verifiedAnnictUrl: string | undefined;
  annictVerifyStale: boolean;
  resolvedUpdatedAfterVerify: boolean;
};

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

  const state = await readWorkImageState(bucket, annictWorkId, row, now);
  const withoutRefetch = serveWithoutRefetch(state);
  if (withoutRefetch) return withoutRefetch;

  const tryCandidates = candidateFetcher(fetchImpl);
  const fetched = await fetchResolvedImage(
    repo,
    state,
    tryCandidates,
    fetchImpl,
    options.malClientId,
  );
  let hit = fetched.hit;
  if (!hit) {
    const knownGood = await serveKnownGoodAfterMiss(repo, state);
    if (knownGood) return knownGood;
    hit = await tryCandidates(state.annictCandidates);
  }
  if (!hit) return recordMiss(repo, state);
  if (state.annictCandidates.includes(hit.url)) {
    return recordVerifiedAnnictUrl(repo, state, hit, fetched.resolvedSource);
  }
  return storeFetchedImage(repo, bucket, state, hit, fetched.resolvedSource);
}

async function readWorkImageState(
  bucket: R2Bucket,
  annictWorkId: number,
  row: WorkImageRow,
  now: Date,
): Promise<WorkImageState & { storedResponse: () => Response }> {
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
  const keyIsFor = (url: string) =>
    ownKey != null &&
    ownKey.startsWith(`${workImageKeyPrefix(annictWorkId, url)}.`);
  const stored = ownKey ? await bucket.get(ownKey) : null;
  const storedFromFallback =
    ownKey != null &&
    (stored?.customMetadata?.source === "kitsu" ||
      stored?.customMetadata?.source === "mal" ||
      (resolvedCandidates.some(keyIsFor) &&
        !allAnnictCandidates.some(keyIsFor)));

  return {
    annictWorkId,
    row,
    now,
    blocked,
    candidates,
    resolvedCandidates,
    allAnnictCandidates,
    annictCandidates,
    inCooldown,
    ownKey,
    stored,
    storedServable: !blocked && storedFromFallback,
    keyMatchesCandidate: candidates.some(keyIsFor),
    ownKeyIsAnnictCopy: annictCandidates.some(keyIsFor),
    verifiedAnnictUrl:
      row.verifiedAnnictImageUrl != null &&
      annictCandidates.includes(row.verifiedAnnictImageUrl)
        ? row.verifiedAnnictImageUrl
        : undefined,
    annictVerifyStale:
      row.imageR2AttemptedAt == null ||
      now.getTime() - row.imageR2AttemptedAt.getTime() >=
        ANNICT_URL_REVERIFY_AFTER_MS,
    resolvedUpdatedAfterVerify:
      row.resolvedAt != null &&
      row.imageR2AttemptedAt != null &&
      row.resolvedAt.getTime() > row.imageR2AttemptedAt.getTime(),
    storedResponse: () =>
      stored
        ? imageResponse(
            stored.body,
            stored.httpMetadata?.contentType ?? "application/octet-stream",
            { etag: stored.httpEtag, fromMal: row.imageSource === "mal" },
          )
        : notFound(),
  };
}

/** 外部に取りに行かずに返せる場合（取り込み済み・確認済みの Annict URL・クールダウン中）。 */
function serveWithoutRefetch(
  state: WorkImageState & { storedResponse: () => Response },
): Response | null {
  const { stored, ownKey, storedServable } = state;
  if (stored && ownKey && storedServable) {
    const isFresh = state.candidates.length === 0 || state.keyMatchesCandidate;
    if (isFresh || state.inCooldown) return state.storedResponse();
  }
  if (
    state.verifiedAnnictUrl &&
    !state.annictVerifyStale &&
    !(state.resolvedUpdatedAfterVerify && state.resolvedCandidates.length > 0)
  ) {
    return redirectToSource(state.verifiedAnnictUrl);
  }
  if (
    state.inCooldown &&
    ((!stored && !ownKey && !state.row.verifiedAnnictImageUrl) ||
      (stored != null && !storedServable))
  ) {
    return notFound();
  }
  return null;
}

function candidateFetcher(fetchImpl: typeof fetch) {
  const tried = new Set<string>();
  return async (urls: string[]): Promise<FetchedCandidate | null> => {
    for (const url of urls) {
      if (tried.has(url)) continue;
      tried.add(url);
      const image = await fetchWorkImage(url, fetchImpl);
      if (image) return { url, image };
    }
    return null;
  };
}

/** 解決済みのフォールバック画像を取り、取れなければ Kitsu / MAL で解決し直して取る。 */
async function fetchResolvedImage(
  repo: ReturnType<typeof worksRepository>,
  state: WorkImageState,
  tryCandidates: ReturnType<typeof candidateFetcher>,
  fetchImpl: typeof fetch,
  malClientId: string | undefined,
): Promise<{ hit: FetchedCandidate | null; resolvedSource: WorkImageSource }> {
  const { row, now, annictWorkId } = state;
  let hit = await tryCandidates(state.resolvedCandidates);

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
    !state.blocked &&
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
      { malClientId },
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
  return { hit, resolvedSource: resolvedSource ?? null };
}

/** フォールバック画像が取れなかったとき、以前に確認できているものを返す。 */
async function serveKnownGoodAfterMiss(
  repo: ReturnType<typeof worksRepository>,
  state: WorkImageState & { storedResponse: () => Response },
): Promise<Response | null> {
  if (state.stored && state.storedServable) {
    await repo.markImageR2Attempted(state.annictWorkId, state.now);
    return state.storedResponse();
  }
  if (state.verifiedAnnictUrl && !state.annictVerifyStale) {
    await repo.markImageR2Attempted(state.annictWorkId, state.now);
    return redirectToSource(state.verifiedAnnictUrl);
  }
  return null;
}

/** Annict の画像は R2 に保存せず、届いた URL を記録してリダイレクトする。 */
async function recordVerifiedAnnictUrl(
  repo: ReturnType<typeof worksRepository>,
  state: WorkImageState,
  hit: FetchedCandidate,
  resolvedSource: WorkImageSource,
): Promise<Response> {
  await repo.linkVerifiedAnnictImageUrl(
    state.annictWorkId,
    hit.url,
    state.now,
    resolvedSource,
  );
  return redirectToSource(hit.url);
}

async function recordMiss(
  repo: ReturnType<typeof worksRepository>,
  state: WorkImageState,
): Promise<Response> {
  const { annictWorkId, now } = state;
  if (state.stored && !state.storedServable) {
    if (state.ownKeyIsAnnictCopy) {
      await repo.clearImageRecords(annictWorkId, now);
    } else {
      await repo.markImageR2Attempted(annictWorkId, now);
    }
    return notFound();
  }
  if (state.row.imageR2Key || state.row.verifiedAnnictImageUrl) {
    await repo.clearImageRecords(annictWorkId, now);
  } else {
    await repo.markImageR2Attempted(annictWorkId, now);
  }
  return notFound();
}

async function storeFetchedImage(
  repo: ReturnType<typeof worksRepository>,
  bucket: R2Bucket,
  state: WorkImageState,
  hit: FetchedCandidate,
  resolvedSource: WorkImageSource,
): Promise<Response> {
  const { annictWorkId, now, ownKey } = state;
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
    resolvedSource,
  );
  if (!linked) {
    await bucket.delete(key).catch(() => {});
    return notFound();
  }
  if (ownKey && ownKey !== key && state.storedServable) {
    await bucket.delete(ownKey).catch(() => {});
  }
  return imageResponse(hit.image.data, hit.image.contentType, {
    fromMal: resolvedSource === "mal",
  });
}
