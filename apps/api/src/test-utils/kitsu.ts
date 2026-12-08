const KITSU_MAPPINGS_URL_PREFIX = "https://kitsu.io/api/edge/mappings";
const KITSU_ANIME_URL_PREFIX = "https://kitsu.io/api/edge/anime/";
const KITSU_ANIME_LIST_URL = "https://kitsu.io/api/edge/anime";

export function isKitsuMappingsUrl(url: string): boolean {
  return url.startsWith(KITSU_MAPPINGS_URL_PREFIX);
}

export function isKitsuAnimeListUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}` === KITSU_ANIME_LIST_URL;
  } catch {
    return false;
  }
}

export function kitsuRequestedMalIds(url: string): number[] {
  const raw = new URL(url).searchParams.get("filter[externalId]") ?? "";
  return raw.split(",").filter(Boolean).map(Number);
}

type KitsuEntry = {
  coverImage?: {
    extraLarge?: string | null;
    large?: string | null;
    medium?: string | null;
  } | null;
} | null;

export function makeKitsuResponse(
  entries: Record<string, KitsuEntry>,
): Response {
  const data: unknown[] = [];
  const included: unknown[] = [];
  for (const [key, node] of Object.entries(entries)) {
    if (!node) continue;
    const malId = key.slice(1);
    const kitsuId = `k${malId}`;
    const poster =
      node.coverImage?.extraLarge ??
      node.coverImage?.large ??
      node.coverImage?.medium ??
      null;
    data.push({
      id: `map-${malId}`,
      type: "mappings",
      attributes: { externalSite: "myanimelist/anime", externalId: malId },
      relationships: { item: { data: { id: kitsuId, type: "anime" } } },
    });
    included.push({
      id: kitsuId,
      type: "anime",
      attributes: { posterImage: poster ? { large: poster } : null },
    });
  }
  return new Response(JSON.stringify({ data, included }), {
    status: 200,
    headers: { "Content-Type": "application/vnd.api+json" },
  });
}

export function makeKitsuAnimeListResponse(
  posters: Record<string, string | null>,
): Response {
  const data = Object.entries(posters).map(([kitsuId, poster]) => ({
    id: kitsuId,
    type: "anime",
    attributes: { posterImage: poster ? { large: poster } : null },
  }));
  return new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { "Content-Type": "application/vnd.api+json" },
  });
}

export function isKitsuCharactersUrl(url: string): boolean {
  if (!url.startsWith(KITSU_ANIME_URL_PREFIX)) return false;
  try {
    return new URL(url).pathname.endsWith("/characters");
  } catch {
    return false;
  }
}

type KitsuCharacterEntry = {
  id: string;
  canonicalName?: string | null;
  names?: Record<string, string | null> | null;
  otherNames?: (string | null)[] | null;
  image?: {
    large?: string | null;
    original?: string | null;
    medium?: string | null;
    small?: string | null;
  } | null;
};

export function makeKitsuCharactersResponse(
  characters: KitsuCharacterEntry[],
  next: string | null = null,
): Response {
  const data = characters.map((c) => ({
    id: `mc-${c.id}`,
    type: "mediaCharacters",
    relationships: {
      character: { data: { type: "characters", id: c.id } },
    },
  }));
  const included = characters.map((c) => ({
    id: c.id,
    type: "characters",
    attributes: {
      canonicalName: c.canonicalName ?? null,
      name: c.canonicalName ?? null,
      names: c.names ?? null,
      otherNames: c.otherNames ?? [],
      image: c.image ?? null,
    },
  }));
  return new Response(
    JSON.stringify({
      data,
      included,
      links: next ? { next } : {},
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/vnd.api+json" },
    },
  );
}
