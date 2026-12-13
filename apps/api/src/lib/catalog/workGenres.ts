import type { DrizzleDb } from "@/db/client";
import { worksRepository } from "@/features/works/repository";
import {
  MAL_MAX_LOOKUPS_PER_CALL,
  resolveKitsuAnimeIds,
} from "./imageFallback";
import { pickRandomBatch, safeFetch } from "./externalFetch";
import { fetchKitsuInChunks, KITSU_BATCH_SIZE } from "./kitsuChunks";
import { runPendingCatalogJob } from "./pendingJob";

const KITSU_ANIME_ENDPOINT = "https://kitsu.io/api/edge/anime";
const MAL_ANIME_ENDPOINT = "https://api.myanimelist.net/v2/anime";
const REMOTE_FETCH_TIMEOUT_MS = 6000;

// Kitsu の作品リソースで、1 リクエストに詰め込む最大件数
// （JSON:API の page[limit] 上限 20 に合わせる）。

export const GENRE_FETCH_ATTEMPT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export const GENRE_EMPTY_REFETCH_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

const PENDING_GENRE_RESOLVE_LIMIT = 40;

export type WorkGenreInput = {
  annictWorkId: number;
  malAnimeId: number | null;
  kitsuAnimeId: number | null;
};

export type WorkGenreResult =
  | { kind: "hit"; genres: [string, ...string[]] }
  | { kind: "none" }
  | { kind: "unknown" };

function toWorkGenreResult(names: string[]): WorkGenreResult {
  const [first, ...rest] = names;
  return first !== undefined
    ? { kind: "hit", genres: [first, ...rest] }
    : { kind: "none" };
}

export async function resolvePendingWorkGenres(
  db: DrizzleDb,
  limit = PENDING_GENRE_RESOLVE_LIMIT,
  options: { malClientId?: string | undefined; fetchImpl?: typeof fetch } = {},
): Promise<number> {
  const repo = worksRepository(db);
  const now = new Date();
  return runPendingCatalogJob({
    eventPrefix: "work_genres",
    loadTargets: {
      stage: "get_pending_genre_works",
      run: () =>
        repo.getPendingGenreWorks(
          limit,
          new Date(now.getTime() - GENRE_FETCH_ATTEMPT_COOLDOWN_MS),
          new Date(now.getTime() - GENRE_EMPTY_REFETCH_AFTER_MS),
        ),
    },
    markAttempted: {
      stage: "mark_genre_fetch_attempted",
      run: (ids) => repo.markGenreFetchAttempted(ids, now),
    },
    resolve: (targets) =>
      resolveGenresForWorks(targets, options.fetchImpl, {
        malClientId: options.malClientId,
      }),
    persist: (annictWorkId, result: WorkGenreResult) => {
      if (result.kind === "unknown") return null;
      const genres = result.kind === "hit" ? result.genres : [];
      const resolvedAt = new Date();
      return () => repo.updateWorkGenres(annictWorkId, genres, resolvedAt);
    },
  });
}

export async function resolveGenresForWorks(
  inputs: WorkGenreInput[],
  fetchImpl: typeof fetch = fetch,
  options: { malClientId?: string | undefined } = {},
): Promise<Map<number, WorkGenreResult>> {
  const out = new Map<number, WorkGenreResult>();
  if (inputs.length === 0) return out;

  const malIds = uniqueIds(inputs.map((i) => i.malAnimeId));
  const { ids: kitsuByMalId, complete: mappingComplete } =
    await resolveKitsuAnimeIds(malIds, fetchImpl);

  const kitsuIdByWork = new Map<number, number>();
  for (const input of inputs) {
    const raw =
      input.malAnimeId != null
        ? Number(kitsuByMalId.get(input.malAnimeId))
        : input.kitsuAnimeId;
    const kitsuId =
      typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0
        ? raw
        : null;
    if (kitsuId != null) kitsuIdByWork.set(input.annictWorkId, kitsuId);
  }
  const kitsuCategories = await fetchKitsuCategoryMap(
    [...new Set(kitsuIdByWork.values())],
    fetchImpl,
  );

  const malFallbackIds = new Set<number>();
  for (const input of inputs) {
    const kitsuId = kitsuIdByWork.get(input.annictWorkId);
    if (kitsuId == null) {
      if (input.malAnimeId != null && !mappingComplete) {
        out.set(input.annictWorkId, { kind: "unknown" });
      } else if (input.malAnimeId != null) {
        malFallbackIds.add(input.malAnimeId);
      } else {
        out.set(input.annictWorkId, { kind: "none" });
      }
      continue;
    }
    if (kitsuCategories.unresolved.has(kitsuId)) {
      out.set(input.annictWorkId, { kind: "unknown" });
      continue;
    }
    const categories = kitsuCategories.hits.get(kitsuId);
    if (categories && categories.length > 0) {
      out.set(input.annictWorkId, toWorkGenreResult(categories));
    } else if (input.malAnimeId != null) {
      malFallbackIds.add(input.malAnimeId);
    } else {
      out.set(input.annictWorkId, { kind: "none" });
    }
  }

  if (options.malClientId) {
    const mal = await fetchMalGenreHits(
      [...malFallbackIds],
      options.malClientId,
      fetchImpl,
    );
    for (const input of inputs) {
      if (out.has(input.annictWorkId)) continue;
      const genres =
        input.malAnimeId != null ? mal.hits.get(input.malAnimeId) : undefined;
      out.set(
        input.annictWorkId,
        genres !== undefined ? toWorkGenreResult(genres) : { kind: "unknown" },
      );
    }
  } else {
    for (const input of inputs) {
      if (!out.has(input.annictWorkId)) {
        out.set(input.annictWorkId, { kind: "none" });
      }
    }
  }
  return out;
}

function uniqueIds(ids: (number | null)[]): number[] {
  return Array.from(new Set(ids)).filter(
    (id): id is number => id != null && Number.isSafeInteger(id) && id > 0,
  );
}

async function fetchKitsuCategoryMap(
  kitsuIds: number[],
  fetchImpl: typeof fetch,
): Promise<{ hits: Map<number, string[]>; unresolved: Set<number> }> {
  return fetchKitsuInChunks(kitsuIds, (chunk) =>
    fetchKitsuAnimeCategories(chunk, fetchImpl),
  );
}

async function fetchKitsuAnimeCategories(
  kitsuIds: number[],
  fetchImpl: typeof fetch,
): Promise<{ hits: [number, string[]][]; complete: boolean }> {
  const url = new URL(KITSU_ANIME_ENDPOINT);
  url.searchParams.set("filter[id]", kitsuIds.join(","));
  url.searchParams.set("include", "categories");
  url.searchParams.set("fields[anime]", "categories");
  url.searchParams.set("fields[categories]", "title,slug");
  url.searchParams.set("page[limit]", String(KITSU_BATCH_SIZE));

  const res = await safeFetch(
    fetchImpl,
    url.toString(),
    { headers: { Accept: "application/vnd.api+json" } },
    REMOTE_FETCH_TIMEOUT_MS,
  );
  if (!res || !res.ok) return { hits: [], complete: false };

  let json: KitsuAnimeCategoriesResponse;
  try {
    json = await res.json<KitsuAnimeCategoriesResponse>();
  } catch {
    return { hits: [], complete: false };
  }
  if (!Array.isArray(json.data)) return { hits: [], complete: false };

  const categoryTitleById = new Map<string, string>();
  for (const item of json.included ?? []) {
    if (item?.type !== "categories" || !item.id) continue;
    const title = kitsuCategoryTitle(item.attributes);
    if (title) categoryTitleById.set(item.id, title);
  }

  const requested = new Set(kitsuIds);
  const hits: [number, string[]][] = [];
  for (const item of json.data) {
    if (item?.type !== "anime" || !item.id) continue;
    const kitsuId = Number(item.id);
    if (!requested.has(kitsuId)) continue;
    const names = (item.relationships?.categories?.data ?? []).flatMap(
      (ref) => {
        if (ref?.type !== "categories" || !ref.id) return [];
        const title = categoryTitleById.get(ref.id);
        return title ? [title] : [];
      },
    );
    hits.push([kitsuId, dedupeNames(names)]);
  }
  return { hits, complete: true };
}

type KitsuAnimeCategoriesResponse = {
  data?:
    | ({
        id?: string;
        type?: string;
        relationships?: {
          categories?: {
            data?: ({ id?: string; type?: string } | null)[] | null;
          } | null;
        } | null;
      } | null)[]
    | null;
  included?: ({
    id?: string;
    type?: string;
    attributes?: {
      title?: string | null;
      slug?: string | null;
    } | null;
  } | null)[];
};

function kitsuCategoryTitle(
  attributes:
    | { title?: string | null; slug?: string | null }
    | null
    | undefined,
): string | null {
  return attributes?.title?.trim() || attributes?.slug?.trim() || null;
}

async function fetchMalGenreHits(
  malIds: number[],
  clientId: string,
  fetchImpl: typeof fetch,
): Promise<{ hits: Map<number, string[]>; unresolved: Set<number> }> {
  const { picked: lookups, deferred } = pickRandomBatch(
    malIds,
    MAL_MAX_LOOKUPS_PER_CALL,
  );
  const hits = new Map<number, string[]>();
  const unresolved = new Set<number>(deferred);
  const results = await Promise.all(
    lookups.map((malId) => fetchMalGenres(malId, clientId, fetchImpl)),
  );
  for (const [index, result] of results.entries()) {
    const malId = lookups[index];
    if (malId === undefined) continue;
    if (result.kind === "unknown") unresolved.add(malId);
    else hits.set(malId, dedupeNames(result.names));
  }
  return { hits, unresolved };
}

type MalGenresFetchResult =
  | { kind: "resolved"; names: string[] }
  | { kind: "unknown" };

async function fetchMalGenres(
  malId: number,
  clientId: string,
  fetchImpl: typeof fetch,
): Promise<MalGenresFetchResult> {
  const url = new URL(`${MAL_ANIME_ENDPOINT}/${malId}`);
  url.searchParams.set("fields", "genres,themes");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_FETCH_TIMEOUT_MS);
  let json: MalAnimeGenresResponse;
  try {
    const res = await fetchImpl(url.toString(), {
      headers: { "X-MAL-CLIENT-ID": clientId },
      signal: controller.signal,
    });
    if (res.status === 404) return { kind: "resolved", names: [] };
    if (!res.ok) return { kind: "unknown" };
    json = await res.json<MalAnimeGenresResponse>();
  } catch {
    return { kind: "unknown" };
  } finally {
    clearTimeout(timer);
  }
  const names = [...(json?.genres ?? []), ...(json?.themes ?? [])].flatMap(
    (entry) => (entry?.name?.trim() ? [entry.name.trim()] : []),
  );
  return { kind: "resolved", names };
}

type MalAnimeGenresResponse = {
  genres?: ({ name?: string | null } | null)[] | null;
  themes?: ({ name?: string | null } | null)[] | null;
} | null;

function dedupeNames(names: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}
