import type { ImageSource } from "@/db/schema";
import { pickRandomBatch, safeFetch } from "./externalFetch";
const KITSU_MAPPINGS_ENDPOINT = "https://kitsu.io/api/edge/mappings";
const KITSU_ANIME_ENDPOINT = "https://kitsu.io/api/edge/anime";
const MAL_ANIME_ENDPOINT = "https://api.myanimelist.net/v2/anime";

const PLACEHOLDER_HOST_PATTERNS = [
  /pbs\.twimg\.com/i,
  /twimg\.com/i,
  /graph\.facebook\.com/i,
  /fbcdn\.net/i,
];

function isInsecureHttpUrl(url: string): boolean {
  return /^http:/i.test(url.trim());
}

export function isPlaceholderImageUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (isInsecureHttpUrl(trimmed)) return true;
  return isSnsImageUrl(trimmed);
}

export function isSnsImageUrl(url: string): boolean {
  return PLACEHOLDER_HOST_PATTERNS.some((re) => re.test(url));
}

export const IMAGE_FALLBACK_NONE_RESOLVE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

type ImageFallbackSource = Extract<ImageSource, "kitsu" | "mal">;

/**
 * 削除依頼（MAL API 規約 3(e)）で画像を消した作品の image_source（issue #241）。
 * 補完の解決結果としては書かず、削除スクリプト（scripts/takedown-work-images.sh）
 * だけが立てる。この行は cron・画像プロキシ・検索のどの経路でも補完 URL を
 * 取り直さない（Annict の元の image_url は MAL 由来ではないので配信してよい）。
 */
export const IMAGE_SOURCE_BLOCKED = "blocked" satisfies ImageSource;

export type ImageFallbackInput = {
  annictWorkId: number;
  malAnimeId: number | null;
  kitsuAnimeId?: number | null;
};

export type ImageFallbackResult =
  | {
      kind: "hit";
      annictWorkId: number;
      malAnimeId: number | null;
      resolvedImageUrl: string;
      imageSource: ImageFallbackSource;
    }
  | {
      kind: "none";
      annictWorkId: number;
      malAnimeId: number | null;
    }
  | {
      kind: "unknown";
      annictWorkId: number;
      malAnimeId: number | null;
    };

export type KitsuImageResult =
  | {
      kind: "hit";
      annictWorkId: number;
      malAnimeId: number | null;
      resolvedImageUrl: string;
      imageSource: "kitsu";
    }
  | {
      kind: "unknown";
      annictWorkId: number;
      malAnimeId: number | null;
    };

// Kitsu の mappings で、1 リクエストに詰め込む最大件数。
// JSON:API の page[limit] の上限が 20 なので、それに合わせる。
const KITSU_BATCH_SIZE = 20;
const KITSU_MAX_PAGES = 3;

// MAL API に 1 回の解決で問い合わせる最大件数。MAL API は作品 1 件ずつの
// エンドポイントしかなく、cron 1 回のサブリクエスト予算（Free プラン 50）と
// MAL サーバーへの負荷（規約 6 条）の両方を考えて小さく保つ。
export const MAL_MAX_LOOKUPS_PER_CALL = 10;

const REMOTE_FETCH_TIMEOUT_MS = 6000;

// HTTP-triggered Workers の waitUntil はレスポンス後 30 秒で未完了タスクが
// キャンセルされる。Kitsu 1 バッチの最悪タイムアウトを踏んでも
// 30 秒内に収まりやすいよう、1 リクエストで裏解決する件数を小さく保つ。
export const IMAGE_FALLBACK_MAX_TARGETS_PER_INVOCATION = 3;

export function limitImageFallbackTargets<T>(targets: T[]): T[] {
  return targets.slice(0, IMAGE_FALLBACK_MAX_TARGETS_PER_INVOCATION);
}

export async function resolveImagesForWorks(
  inputs: ImageFallbackInput[],
  fetchImpl: typeof fetch = fetch,
  options: { malClientId?: string | undefined } = {},
): Promise<ImageFallbackResult[]> {
  if (inputs.length === 0) return [];

  const [kitsu, posters] = await Promise.all([
    fetchKitsuHits(uniqueMalAnimeIds(inputs), fetchImpl),
    fetchKitsuPosterHits(uniqueKitsuAnimeIds(inputs), fetchImpl),
  ]);

  const kitsuMisses = uniqueMalAnimeIds(inputs).filter(
    (id) => !kitsu.hits.has(id) && !kitsu.unresolved.has(id),
  );
  const mal = options.malClientId
    ? await fetchMalPictureHits(kitsuMisses, options.malClientId, fetchImpl)
    : { hits: new Map<number, string>(), unresolved: new Set<number>() };

  return inputs.map((input): ImageFallbackResult => {
    const malPicture =
      input.malAnimeId != null ? mal.hits.get(input.malAnimeId) : undefined;
    if (malPicture) {
      return {
        kind: "hit",
        annictWorkId: input.annictWorkId,
        malAnimeId: input.malAnimeId,
        resolvedImageUrl: malPicture,
        imageSource: "mal",
      };
    }
    const [resolvedImageUrl, failed] =
      input.malAnimeId != null
        ? ([
            kitsu.hits.get(input.malAnimeId),
            kitsu.unresolved.has(input.malAnimeId) ||
              mal.unresolved.has(input.malAnimeId),
          ] as const)
        : input.kitsuAnimeId != null
          ? ([
              posters.hits.get(input.kitsuAnimeId),
              posters.unresolved.has(input.kitsuAnimeId),
            ] as const)
          : ([undefined, false] as const);
    if (resolvedImageUrl) {
      return {
        kind: "hit",
        annictWorkId: input.annictWorkId,
        malAnimeId: input.malAnimeId,
        resolvedImageUrl,
        imageSource: "kitsu",
      };
    }
    if (failed) {
      return {
        kind: "unknown",
        annictWorkId: input.annictWorkId,
        malAnimeId: input.malAnimeId,
      };
    }
    return {
      kind: "none",
      annictWorkId: input.annictWorkId,
      malAnimeId: input.malAnimeId,
    };
  });
}

export async function resolveImagesViaKitsu(
  inputs: ImageFallbackInput[],
  fetchImpl: typeof fetch = fetch,
): Promise<KitsuImageResult[]> {
  if (inputs.length === 0) return [];

  const [{ hits }, posters] = await Promise.all([
    fetchKitsuHits(uniqueMalAnimeIds(inputs), fetchImpl),
    fetchKitsuPosterHits(uniqueKitsuAnimeIds(inputs), fetchImpl),
  ]);
  return inputs.map((input): KitsuImageResult => {
    const resolvedImageUrl =
      input.malAnimeId != null
        ? hits.get(input.malAnimeId)
        : input.kitsuAnimeId != null
          ? posters.hits.get(input.kitsuAnimeId)
          : undefined;
    return resolvedImageUrl
      ? {
          kind: "hit",
          annictWorkId: input.annictWorkId,
          malAnimeId: input.malAnimeId,
          resolvedImageUrl,
          imageSource: "kitsu",
        }
      : {
          kind: "unknown",
          annictWorkId: input.annictWorkId,
          malAnimeId: input.malAnimeId,
        };
  });
}

function uniqueMalAnimeIds(inputs: ImageFallbackInput[]): number[] {
  return Array.from(new Set(inputs.map((i) => i.malAnimeId))).filter(
    (id): id is number => id != null && Number.isSafeInteger(id) && id > 0,
  );
}

function uniqueKitsuAnimeIds(inputs: ImageFallbackInput[]): number[] {
  return Array.from(
    new Set(
      inputs.filter((i) => i.malAnimeId == null).map((i) => i.kitsuAnimeId),
    ),
  ).filter(
    (id): id is number => id != null && Number.isSafeInteger(id) && id > 0,
  );
}

async function fetchKitsuHits(
  malIds: number[],
  fetchImpl: typeof fetch,
): Promise<{ hits: Map<number, string>; unresolved: Set<number> }> {
  const chunks: number[][] = [];
  for (let i = 0; i < malIds.length; i += KITSU_BATCH_SIZE) {
    chunks.push(malIds.slice(i, i + KITSU_BATCH_SIZE));
  }
  const results = await Promise.all(
    chunks.map((chunk) => fetchKitsuBatch(chunk, fetchImpl)),
  );

  const hits = new Map<number, string>();
  const unresolved = new Set<number>();
  for (const [index, chunkResult] of results.entries()) {
    for (const [malId, url] of chunkResult.hits) {
      hits.set(malId, url);
    }
    if (!chunkResult.complete) {
      for (const malId of chunks[index] ?? []) {
        if (!hits.has(malId)) unresolved.add(malId);
      }
    }
  }
  return { hits, unresolved };
}

async function fetchMalPictureHits(
  malIds: number[],
  clientId: string,
  fetchImpl: typeof fetch,
): Promise<{ hits: Map<number, string>; unresolved: Set<number> }> {
  const { picked: lookups, deferred } = pickRandomBatch(
    malIds,
    MAL_MAX_LOOKUPS_PER_CALL,
  );
  const hits = new Map<number, string>();
  const unresolved = new Set<number>(deferred);
  const results = await Promise.all(
    lookups.map((malId) => fetchMalPicture(malId, clientId, fetchImpl)),
  );
  for (const [index, result] of results.entries()) {
    const malId = lookups[index];
    if (malId === undefined) continue;
    if (result.kind === "unknown") unresolved.add(malId);
    else if (result.kind === "hit") hits.set(malId, result.url);
  }
  return { hits, unresolved };
}

type MalPictureFetchResult =
  | { kind: "hit"; url: string }
  | { kind: "none" }
  | { kind: "unknown" };

async function fetchMalPicture(
  malId: number,
  clientId: string,
  fetchImpl: typeof fetch,
): Promise<MalPictureFetchResult> {
  const url = new URL(`${MAL_ANIME_ENDPOINT}/${malId}`);
  url.searchParams.set("fields", "main_picture");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_FETCH_TIMEOUT_MS);
  let json: MalAnimeResponse;
  try {
    const res = await fetchImpl(url.toString(), {
      headers: { "X-MAL-CLIENT-ID": clientId },
      signal: controller.signal,
    });
    if (res.status === 404) return { kind: "none" };
    if (!res.ok) return { kind: "unknown" };
    json = await res.json<MalAnimeResponse>();
  } catch {
    return { kind: "unknown" };
  } finally {
    clearTimeout(timer);
  }
  const picture = json?.main_picture?.large ?? json?.main_picture?.medium;
  return picture ? { kind: "hit", url: picture } : { kind: "none" };
}

type MalAnimeResponse = {
  main_picture?: { large?: string | null; medium?: string | null } | null;
} | null;

async function fetchKitsuPosterHits(
  kitsuIds: number[],
  fetchImpl: typeof fetch,
): Promise<{ hits: Map<number, string>; unresolved: Set<number> }> {
  const chunks: number[][] = [];
  for (let i = 0; i < kitsuIds.length; i += KITSU_BATCH_SIZE) {
    chunks.push(kitsuIds.slice(i, i + KITSU_BATCH_SIZE));
  }
  const results = await Promise.all(
    chunks.map((chunk) => fetchKitsuAnimePosters(chunk, fetchImpl)),
  );

  const hits = new Map<number, string>();
  const unresolved = new Set<number>();
  for (const [index, chunkResult] of results.entries()) {
    for (const [kitsuId, url] of chunkResult.hits) {
      hits.set(kitsuId, url);
    }
    if (!chunkResult.complete) {
      for (const kitsuId of chunks[index] ?? []) {
        if (!hits.has(kitsuId)) unresolved.add(kitsuId);
      }
    }
  }
  return { hits, unresolved };
}

async function fetchKitsuAnimePosters(
  kitsuIds: number[],
  fetchImpl: typeof fetch,
): Promise<{ hits: [number, string][]; complete: boolean }> {
  const url = new URL(KITSU_ANIME_ENDPOINT);
  url.searchParams.set("filter[id]", kitsuIds.join(","));
  url.searchParams.set("fields[anime]", "posterImage");
  url.searchParams.set("page[limit]", String(KITSU_BATCH_SIZE));

  const res = await safeFetch(
    fetchImpl,
    url.toString(),
    { headers: { Accept: "application/vnd.api+json" } },
    REMOTE_FETCH_TIMEOUT_MS,
  );
  if (!res || !res.ok) return { hits: [], complete: false };

  let json: KitsuAnimeListResponse;
  try {
    json = await res.json<KitsuAnimeListResponse>();
  } catch {
    return { hits: [], complete: false };
  }
  if (!Array.isArray(json.data)) return { hits: [], complete: false };

  const requested = new Set(kitsuIds);
  const hits: [number, string][] = [];
  for (const item of json.data) {
    if (item?.type !== "anime" || !item.id) continue;
    const kitsuId = Number(item.id);
    if (!requested.has(kitsuId)) continue;
    const img = item.attributes?.posterImage;
    const poster = img?.large ?? img?.original ?? img?.medium ?? null;
    if (poster) hits.push([kitsuId, unescapeImageUrl(poster)]);
  }
  return { hits, complete: true };
}

type KitsuAnimeListResponse = {
  data?:
    | ({
        id?: string;
        type?: string;
        attributes?: {
          posterImage?: {
            large?: string | null;
            original?: string | null;
            medium?: string | null;
          } | null;
        } | null;
      } | null)[]
    | null;
};

async function fetchKitsuBatch(
  malIds: number[],
  fetchImpl: typeof fetch,
): Promise<{ hits: [number, string][]; complete: boolean }> {
  const { entries, complete } = await fetchKitsuMappingEntries(
    malIds,
    fetchImpl,
    (entry) => entry.posterUrl !== null,
  );
  const hits = [...entries].flatMap(([malId, entry]) =>
    entry.posterUrl ? [[malId, entry.posterUrl] as [number, string]] : [],
  );
  return { hits, complete };
}

export async function fetchKitsuAnimeIds(
  malIds: number[],
  fetchImpl: typeof fetch = fetch,
): Promise<Map<number, string>> {
  const { ids } = await resolveKitsuAnimeIds(malIds, fetchImpl);
  return ids;
}

export async function resolveKitsuAnimeIds(
  malIds: number[],
  fetchImpl: typeof fetch = fetch,
): Promise<{ ids: Map<number, string>; complete: boolean }> {
  const { entries, complete } = await fetchKitsuMappingEntries(
    malIds,
    fetchImpl,
    () => true,
  );
  return {
    ids: new Map([...entries].map(([malId, entry]) => [malId, entry.animeId])),
    complete,
  };
}

type KitsuMappingEntry = {
  animeId: string;
  posterUrl: string | null;
};

async function fetchKitsuMappingEntries(
  malIds: number[],
  fetchImpl: typeof fetch,
  accept: (entry: KitsuMappingEntry) => boolean,
): Promise<{ entries: Map<number, KitsuMappingEntry>; complete: boolean }> {
  const out = new Map<number, KitsuMappingEntry>();
  if (malIds.length === 0) return { entries: out, complete: true };

  const first = new URL(KITSU_MAPPINGS_ENDPOINT);
  first.searchParams.set("filter[externalSite]", "myanimelist/anime");
  first.searchParams.set("filter[externalId]", malIds.join(","));
  first.searchParams.set("include", "item");
  first.searchParams.set("fields[anime]", "posterImage");
  first.searchParams.set("page[limit]", String(KITSU_BATCH_SIZE));

  const requested = new Set(malIds);

  let next: string | null = first.toString();
  for (let page = 0; next && page < KITSU_MAX_PAGES; page++) {
    const res = await safeFetch(
      fetchImpl,
      next,
      { headers: { Accept: "application/vnd.api+json" } },
      REMOTE_FETCH_TIMEOUT_MS,
    );
    if (!res || !res.ok) return { entries: out, complete: false };

    let json: KitsuMappingsResponse;
    try {
      json = await res.json<KitsuMappingsResponse>();
    } catch {
      return { entries: out, complete: false };
    }

    const posterByAnimeId = new Map<string, string>();
    for (const item of json.included ?? []) {
      if (item?.type !== "anime" || !item.id) continue;
      const img = item.attributes?.posterImage;
      const poster = img?.large ?? img?.original ?? img?.medium ?? null;
      if (poster) posterByAnimeId.set(item.id, unescapeImageUrl(poster));
    }
    for (const mapping of json.data ?? []) {
      const malId = Number(mapping?.attributes?.externalId);
      if (!requested.has(malId) || out.has(malId)) continue;
      const item = mapping?.relationships?.item?.data;
      if (item?.type !== "anime" || !item.id) continue;
      const entry: KitsuMappingEntry = {
        animeId: item.id,
        posterUrl: posterByAnimeId.get(item.id) ?? null,
      };
      if (accept(entry)) out.set(malId, entry);
    }

    next =
      out.size < requested.size && isKitsuMappingsPageUrl(json.links?.next)
        ? (json.links?.next ?? null)
        : null;
  }
  return { entries: out, complete: next === null };
}

function unescapeImageUrl(url: string): string {
  return url.replace(/&amp;/g, "&");
}

type KitsuMappingsResponse = {
  data?: ({
    attributes?: { externalId?: string | null } | null;
    relationships?: {
      item?: { data?: { id?: string; type?: string } | null } | null;
    } | null;
  } | null)[];
  included?: ({
    id?: string;
    type?: string;
    attributes?: {
      posterImage?: {
        large?: string | null;
        original?: string | null;
        medium?: string | null;
      } | null;
    } | null;
  } | null)[];
  links?: { next?: string | null } | null;
};

function isKitsuMappingsPageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const base = new URL(KITSU_MAPPINGS_ENDPOINT);
    return (
      parsed.protocol === "https:" &&
      parsed.host === base.host &&
      parsed.pathname === base.pathname
    );
  } catch {
    return false;
  }
}
