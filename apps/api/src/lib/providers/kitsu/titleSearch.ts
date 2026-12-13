import type { DrizzleDb } from "@api/db/client";
import { worksRepository } from "@api/features/works/repository";

const KITSU_ANIME_ENDPOINT = "https://kitsu.io/api/edge/anime";
const REMOTE_FETCH_TIMEOUT_MS = 6000;

const MAL_SEARCH_BATCH_SIZE = 5;
/**
 * 検索語 1 本あたりの検索結果件数（JSON:API の page[limit] 上限は 20）。
 */
const SEARCH_RESULTS_PER_QUERY = 20;
const MAX_YEAR_DIFF = 1;

export const MAL_SEARCH_ATTEMPT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export type MalSearchInput = {
  annictWorkId: number;
  title: string;
  titleEn: string | null;
  seasonYear: number | null;
};

export type KitsuSearchMedia = {
  kitsuAnimeId: number;
  titles: string[];
  year: number | null;
  malAnimeId: number | null;
};

export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
    .replace(/[\s\p{P}\p{S}]/gu, "");
}

export function pickUniqueKitsuAnime(
  input: MalSearchInput,
  candidates: KitsuSearchMedia[],
): KitsuSearchMedia | null {
  const wanted = new Set(
    [input.title, input.titleEn]
      .filter((t): t is string => !!t?.trim())
      .map(normalizeTitle)
      .filter(Boolean),
  );
  if (wanted.size === 0 || input.seasonYear == null) return null;

  const matched = new Map<number, KitsuSearchMedia>();
  for (const media of candidates) {
    if (!media.titles.some((t) => wanted.has(normalizeTitle(t)))) continue;
    if (
      media.year == null ||
      Math.abs(input.seasonYear - media.year) > MAX_YEAR_DIFF
    ) {
      continue;
    }
    matched.set(media.kitsuAnimeId, media);
  }
  if (matched.size !== 1) return null;
  const [only] = matched.values();
  return only ?? null;
}

type KitsuAnimeSearchResponse = {
  data?: ({
    id?: string;
    type?: string;
    attributes?: {
      titles?: Record<string, string | null> | null;
      canonicalTitle?: string | null;
      abbreviatedTitles?: (string | null)[] | null;
      startDate?: string | null;
    } | null;
    relationships?: {
      mappings?: {
        data?: ({ id?: string; type?: string } | null)[] | null;
      } | null;
    } | null;
  } | null)[];
  included?: ({
    id?: string;
    type?: string;
    attributes?: {
      externalSite?: string | null;
      externalId?: string | null;
    } | null;
  } | null)[];
  links?: { next?: string | null } | null;
  errors?: unknown[];
};

function kitsuSearchUrl(term: string): string {
  const url = new URL(KITSU_ANIME_ENDPOINT);
  url.searchParams.set("filter[text]", term);
  url.searchParams.set("include", "mappings");
  url.searchParams.set("page[limit]", String(SEARCH_RESULTS_PER_QUERY));
  // 照合と MAL ID の引き当てに必要なフィールドだけに絞る
  // （synopsis 等の大きいフィールドを落とす）。relationships.mappings の
  // 参照リンクが要るので fields[anime] には mappings を含める。
  url.searchParams.set(
    "fields[anime]",
    "titles,canonicalTitle,abbreviatedTitles,startDate,mappings",
  );
  url.searchParams.set("fields[mappings]", "externalSite,externalId");
  return url.toString();
}

function kitsuStartYear(startDate: string | null | undefined): number | null {
  const year = Number(startDate?.slice(0, 4));
  return Number.isSafeInteger(year) && year > 0 ? year : null;
}

function toSearchMedia(json: KitsuAnimeSearchResponse): KitsuSearchMedia[] {
  const malIdByMappingId = new Map<string, number>();
  for (const item of json.included ?? []) {
    if (item?.type !== "mappings" || !item.id) continue;
    const attr = item.attributes;
    if (attr?.externalSite !== "myanimelist/anime") continue;
    const malId = Number(attr.externalId);
    if (Number.isSafeInteger(malId) && malId > 0) {
      malIdByMappingId.set(item.id, malId);
    }
  }

  const out: KitsuSearchMedia[] = [];
  for (const node of json.data ?? []) {
    if (node?.type !== "anime") continue;
    const kitsuAnimeId = Number(node.id);
    if (!Number.isSafeInteger(kitsuAnimeId) || kitsuAnimeId <= 0) continue;
    const attr = node.attributes;
    const titles = [
      ...Object.values(attr?.titles ?? {}),
      attr?.canonicalTitle,
      ...(attr?.abbreviatedTitles ?? []),
    ].filter((t): t is string => !!t?.trim());
    let malAnimeId: number | null = null;
    for (const ref of node.relationships?.mappings?.data ?? []) {
      if (ref?.type !== "mappings" || !ref.id) continue;
      const malId = malIdByMappingId.get(ref.id);
      if (malId != null) {
        malAnimeId = malId;
        break;
      }
    }
    out.push({
      kitsuAnimeId,
      titles,
      year: kitsuStartYear(attr?.startDate),
      malAnimeId,
    });
  }
  return out;
}

export async function searchKitsuAnimeByTitle(
  inputs: MalSearchInput[],
  fetchImpl: typeof fetch = fetch,
): Promise<Map<number, KitsuSearchMedia> | null> {
  if (inputs.length === 0) return new Map();

  const candidatesByWork = new Map<number, KitsuSearchMedia[]>();
  const truncated = new Set<number>();
  for (const input of inputs) {
    const terms = [...new Set([input.title, input.titleEn])].filter(
      (t): t is string => !!t?.trim(),
    );
    for (const term of terms) {
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        REMOTE_FETCH_TIMEOUT_MS,
      );
      let json: KitsuAnimeSearchResponse;
      try {
        const res = await fetchImpl(kitsuSearchUrl(term), {
          headers: { Accept: "application/vnd.api+json" },
          signal: controller.signal,
        });
        if (!res.ok) return null;
        json = await res.json<KitsuAnimeSearchResponse>();
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
      if (json === null || typeof json !== "object" || Array.isArray(json)) {
        return null;
      }
      if (json.errors?.length || !Array.isArray(json.data)) return null;
      if (json.links?.next) truncated.add(input.annictWorkId);
      const list = candidatesByWork.get(input.annictWorkId) ?? [];
      list.push(...toSearchMedia(json));
      candidatesByWork.set(input.annictWorkId, list);
    }
  }

  const out = new Map<number, KitsuSearchMedia>();
  for (const input of inputs) {
    if (truncated.has(input.annictWorkId)) continue;
    const media = pickUniqueKitsuAnime(
      input,
      candidatesByWork.get(input.annictWorkId) ?? [],
    );
    if (media) out.set(input.annictWorkId, media);
  }
  return out;
}

export async function resolveMissingMalIds(
  db: DrizzleDb,
  options: { now?: Date; fetchImpl?: typeof fetch; limit?: number } = {},
): Promise<number> {
  const now = options.now ?? new Date();
  const repo = worksRepository(db);
  const targets = await repo.getMalSearchTargets(
    options.limit ?? MAL_SEARCH_BATCH_SIZE,
    new Date(now.getTime() - MAL_SEARCH_ATTEMPT_COOLDOWN_MS),
  );
  if (targets.length === 0) return 0;

  const found = await searchKitsuAnimeByTitle(targets, options.fetchImpl);
  if (!found) return 0;

  for (const [annictWorkId, media] of found) {
    if (media.malAnimeId != null) {
      await repo.updateMalAnimeIdFromSearch(
        annictWorkId,
        media.malAnimeId,
        media.kitsuAnimeId,
        now,
      );
    } else {
      await repo.updateKitsuAnimeIdFromSearch(
        annictWorkId,
        media.kitsuAnimeId,
        now,
      );
    }
  }
  const notFound = targets
    .map((t) => t.annictWorkId)
    .filter((id) => !found.has(id));
  if (notFound.length > 0) {
    await repo.markMalSearchAttempted(notFound, now);
  }
  return found.size;
}
