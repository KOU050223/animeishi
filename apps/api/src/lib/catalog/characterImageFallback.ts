import type { AnnictCharacterSummary } from "@api/lib/annict/client";
import { fetchKitsuAnimeIds } from "./imageFallback";
import { budgetedFetch, safeFetch } from "./externalFetch";

const KITSU_CHARACTERS_ENDPOINT_BASE = "https://kitsu.io/api/edge/anime";
const REMOTE_FETCH_TIMEOUT_MS = 6000;

// Kitsu のキャラクター一覧は JSON:API のページングで返る（page[limit] の
// 上限は 20）。
const KITSU_CHARACTERS_PAGE_LIMIT = 20;
const KITSU_CHARACTERS_MAX_PAGES = 10;
const KITSU_RELATED_ANIME_MAX = 2;
const KITSU_RELATIONSHIP_MAX_HOPS = 2;
// 作品詳細の 1 リクエストで Kitsu に送る上限。Workers Free のサブリクエスト上限
// （50）から、同じリクエスト内の Annict・D1 の分を残す。上のページ数・作品数の
// 上限から求まる最悪値より小さく、超えた分は取得を打ち切って、それまでに
// 集めたキャラクターを返す。
const KITSU_CHARACTERS_SUBREQUEST_BUDGET = 20;
const KITSU_RELATED_ROLES = new Set([
  "prequel",
  "parent_story",
  "full_story",
  "sequel",
  "side_story",
]);

export type KitsuCharacter = {
  names: string[];
  imageUrl: string | null;
};

type KitsuMediaCharactersResponse = {
  data?: ({
    relationships?: {
      character?: { data?: { id?: string; type?: string } | null } | null;
    } | null;
  } | null)[];
  included?: ({
    id?: string;
    type?: string;
    attributes?: {
      canonicalName?: string | null;
      name?: string | null;
      names?: Record<string, string | null> | null;
      otherNames?: (string | null)[] | null;
      image?: {
        large?: string | null;
        original?: string | null;
        medium?: string | null;
        small?: string | null;
      } | null;
    } | null;
  } | null)[];
  links?: { next?: string | null } | null;
};

type KitsuMediaRelationshipsResponse = {
  data?: ({
    attributes?: { role?: string | null } | null;
    relationships?: {
      destination?: { data?: { id?: string; type?: string } | null } | null;
    } | null;
  } | null)[];
};

export async function fetchKitsuCharacters(
  malAnimeId: number,
  unbudgetedFetch: typeof fetch = fetch,
): Promise<KitsuCharacter[]> {
  const fetchImpl = budgetedFetch(
    unbudgetedFetch,
    KITSU_CHARACTERS_SUBREQUEST_BUDGET,
  );
  const animeIds = await fetchKitsuAnimeIds([malAnimeId], fetchImpl);
  const kitsuAnimeId = animeIds.get(malAnimeId);
  if (!kitsuAnimeId) return [];

  const out = new Map<string, KitsuCharacter>();
  await fetchCharactersForAnime(kitsuAnimeId, fetchImpl, out);
  if (out.size > 0) return [...out.values()];

  const seen = new Set([kitsuAnimeId]);
  const queue: { id: string; hops: number }[] = [{ id: kitsuAnimeId, hops: 0 }];
  let checked = 0;
  while (queue.length && checked < KITSU_RELATED_ANIME_MAX) {
    const current = queue.shift()!;
    if (current.hops >= KITSU_RELATIONSHIP_MAX_HOPS) continue;
    const related = await fetchRelatedAnimeIds(current.id, fetchImpl);
    for (const id of related) {
      if (seen.has(id) || checked >= KITSU_RELATED_ANIME_MAX) continue;
      seen.add(id);
      checked++;
      await fetchCharactersForAnime(id, fetchImpl, out);
      if (current.hops + 1 < KITSU_RELATIONSHIP_MAX_HOPS) {
        queue.push({ id, hops: current.hops + 1 });
      }
    }
  }
  return [...out.values()];
}

async function fetchRelatedAnimeIds(
  animeId: string,
  fetchImpl: typeof fetch,
): Promise<string[]> {
  const url = new URL(
    `${KITSU_CHARACTERS_ENDPOINT_BASE}/${animeId}/media-relationships`,
  );
  url.searchParams.set("include", "destination");
  url.searchParams.set("page[limit]", "20");
  const res = await safeFetch(
    fetchImpl,
    url.toString(),
    {
      headers: { Accept: "application/vnd.api+json" },
    },
    REMOTE_FETCH_TIMEOUT_MS,
  );
  if (!res?.ok) return [];
  try {
    const json = await res.json<KitsuMediaRelationshipsResponse>();
    return (json.data ?? []).flatMap((row) => {
      const destination = row?.relationships?.destination?.data;
      return KITSU_RELATED_ROLES.has(row?.attributes?.role ?? "") &&
        destination?.type === "anime" &&
        destination.id
        ? [destination.id]
        : [];
    });
  } catch {
    return [];
  }
}

async function fetchCharactersForAnime(
  kitsuAnimeId: string,
  fetchImpl: typeof fetch,
  out: Map<string, KitsuCharacter>,
): Promise<void> {
  const first = new URL(
    `${KITSU_CHARACTERS_ENDPOINT_BASE}/${kitsuAnimeId}/characters`,
  );
  first.searchParams.set("include", "character");
  // main が supporting より先に来るよう role でソートする。
  first.searchParams.set("sort", "role");
  first.searchParams.set("page[limit]", String(KITSU_CHARACTERS_PAGE_LIMIT));
  first.searchParams.set("fields[mediaCharacters]", "character");
  first.searchParams.set(
    "fields[characters]",
    "canonicalName,names,otherNames,name,image",
  );

  let next: string | null = first.toString();
  for (let page = 0; next && page < KITSU_CHARACTERS_MAX_PAGES; page++) {
    const res = await safeFetch(
      fetchImpl,
      next,
      { headers: { Accept: "application/vnd.api+json" } },
      REMOTE_FETCH_TIMEOUT_MS,
    );
    if (!res || !res.ok) break;

    let json: KitsuMediaCharactersResponse;
    try {
      json = await res.json<KitsuMediaCharactersResponse>();
    } catch {
      break;
    }

    const characterById = new Map<string, KitsuCharacter>();
    for (const item of json.included ?? []) {
      if (item?.type !== "characters" || !item.id) continue;
      const attr = item.attributes;
      const names = [
        attr?.canonicalName,
        attr?.name,
        ...Object.values(attr?.names ?? {}),
        ...(attr?.otherNames ?? []),
      ].filter((n): n is string => !!n);
      const img = attr?.image;
      characterById.set(item.id, {
        names,
        // 派生（large 等）は破損しているものが混ざるため original を優先する
        // （issue #474）。original が無いキャラだけ派生画像にフォールバック。
        imageUrl:
          img?.original ?? img?.large ?? img?.medium ?? img?.small ?? null,
      });
    }
    for (const row of json.data ?? []) {
      const ref = row?.relationships?.character?.data;
      if (ref?.type !== "characters" || !ref.id) continue;
      const character = characterById.get(ref.id);
      if (character && !out.has(ref.id)) out.set(ref.id, character);
    }

    next = isKitsuCharactersPageUrl(json.links?.next, kitsuAnimeId)
      ? (json.links?.next ?? null)
      : null;
  }
}

function isKitsuCharactersPageUrl(
  url: string | null | undefined,
  kitsuAnimeId: string,
): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const base = new URL(KITSU_CHARACTERS_ENDPOINT_BASE);
    return (
      parsed.protocol === "https:" &&
      parsed.host === base.host &&
      parsed.pathname === `${base.pathname}/${kitsuAnimeId}/characters`
    );
  } catch {
    return false;
  }
}

const ANILIST_IMAGE_HOST_PATTERN = /(^|\.)(anilist\.co|anili\.st)$/i;

export function isAnilistImageUrl(url: string): boolean {
  try {
    return ANILIST_IMAGE_HOST_PATTERN.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

const KITSU_DERIVATIVE_IMAGE_HOST_PATTERN = /(^|\.)kitsu\.(app|io)$/i;
const KITSU_DERIVATIVE_IMAGE_PATH_PATTERN =
  /^\/character\/\d+\/image\/(?:tiny|small|medium|large)-/i;

export function isKitsuDerivativeImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      KITSU_DERIVATIVE_IMAGE_HOST_PATTERN.test(parsed.hostname) &&
      KITSU_DERIVATIVE_IMAGE_PATH_PATTERN.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export function normalizeCharacterName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
    .replace(/[\s・･·．.、,。'’'"“”\-‐‑–—−~〜()（）[\]【】]/g, "");
}

function nameCandidates(
  rawNames: string[],
  options: { includeOrderSwapped?: boolean } = {},
): string[] {
  const direct = new Set<string>();
  const swapped = new Set<string>();
  for (const raw of rawNames) {
    for (const variant of [raw, raw.replace(/[(（][^)）]*[)）]/g, "")]) {
      const normalized = normalizeCharacterName(variant);
      if (normalized) direct.add(normalized);
      const orderSwapped = orderSwappedName(variant);
      if (orderSwapped) {
        const normalizedSwapped = normalizeCharacterName(orderSwapped);
        if (normalizedSwapped) swapped.add(normalizedSwapped);
      }
    }
  }
  if (!options.includeOrderSwapped) return [...direct];
  return [...direct, ...[...swapped].filter((key) => !direct.has(key))];
}

function orderSwappedName(raw: string): string | null {
  const tokens = raw
    .replace(/[(（][^)）]*[)）]/g, "")
    .split(/[\s・･·]+/)
    .filter(Boolean);
  if (tokens.length !== 2) return null;
  return `${tokens[1]} ${tokens[0]}`;
}

export function matchCharacterImages(
  annictCharacters: Pick<
    AnnictCharacterSummary,
    "annictCharacterId" | "name" | "nameKana" | "nameEn"
  >[],
  kitsuCharacters: KitsuCharacter[],
): Map<number, string> {
  const toKeys = (names: (string | null)[]) =>
    nameCandidates(
      names.filter((n): n is string => n !== null),
      { includeOrderSwapped: true },
    );
  const byName = new Map<string, KitsuCharacter | "ambiguous">();
  for (const c of kitsuCharacters) {
    for (const key of nameCandidates(c.names)) {
      const prev = byName.get(key);
      if (prev === undefined) {
        byName.set(key, c);
      } else if (prev !== c) {
        byName.set(key, "ambiguous");
      }
    }
  }

  const matched = new Map<number, KitsuCharacter>();
  for (const ch of annictCharacters) {
    const keys = toKeys([ch.name, ch.nameKana, ch.nameEn]);
    for (const key of keys) {
      const hit = byName.get(key);
      if (hit && hit !== "ambiguous") {
        matched.set(ch.annictCharacterId, hit);
        break;
      }
    }
  }

  const kitsuUseCount = new Map<KitsuCharacter, number>();
  for (const c of matched.values()) {
    kitsuUseCount.set(c, (kitsuUseCount.get(c) ?? 0) + 1);
  }

  const out = new Map<number, string>();
  for (const [annictCharacterId, c] of matched) {
    if ((kitsuUseCount.get(c) ?? 0) > 1) continue;
    if (c.imageUrl) out.set(annictCharacterId, c.imageUrl);
  }
  return out;
}
