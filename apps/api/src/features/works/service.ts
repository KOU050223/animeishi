import { normalizeSearchText } from "@animeishi/shared";
import type {
  AnnictCatalogEntry,
  AnnictWorkDetail,
  AnnictWorkFields,
} from "@api/lib/annict/client";
import type { AnnictWorkCatalog } from "@api/lib/annict/workCatalog";
import {
  readSeasonWorksCache,
  writeSeasonWorksCache,
} from "@api/lib/catalog/seasonWorksCache";
import {
  readWorkCache,
  workCacheUrl,
  writeWorkCache,
} from "@api/lib/catalog/workSearchCache";
import {
  isPlaceholderImageUrl,
  resolveImagesViaKitsu,
} from "@api/lib/catalog/imageFallback";
import { workImageUrl } from "@api/lib/catalog/workImage";
import { isUnchangedCachedWork, type WorksRepository } from "./repository";
import { rankTitleSearchWorks } from "./titleSearchRanking";
import { hashtagToAlias } from "./titleAliases";

type WorksPage = {
  works: AnnictCatalogEntry[];
  hasNextPage: boolean;
  endCursor: string | null;
};

export async function searchSeasonWorks(
  catalog: AnnictWorkCatalog,
  season: string,
  after: string | null,
): Promise<WorksPage> {
  if (after) {
    return catalog.searchBySeason(season, after);
  }
  const cached = await readSeasonWorksCache(season);
  if (cached) {
    return { works: cached, hasNextPage: false, endCursor: null };
  }
  const result = await catalog.searchBySeason(season, null);
  if (!result.hasNextPage) {
    await writeSeasonWorksCache(season, result.works);
  }
  return result;
}

const PUBLIC_SEASON_PAGE_CACHE_TTL_MS = 30 * 60 * 1000;

export function publicSeasonPageCacheUrl(
  season: string,
  after: string | null,
): string {
  const cursor = after ? `?after=${encodeURIComponent(after)}` : "";
  return workCacheUrl(
    `public-season-page/${encodeURIComponent(season)}${cursor}`,
  );
}

/**
 * 未ログインでも呼べる公開一覧用。続きのページや全件が 1 ページに収まらない
 * シーズンは searchSeasonWorks ではキャッシュされず、繰り返し呼ばれると共用
 * トークンの Annict 枠を使い切るため、シーズンとカーソルの組でページごとに持つ。
 */
export async function searchSeasonWorksForPublic(
  catalog: AnnictWorkCatalog,
  season: string,
  after: string | null,
): Promise<WorksPage> {
  const url = publicSeasonPageCacheUrl(season, after);
  const cached = await readWorkCache<WorksPage>(
    url,
    PUBLIC_SEASON_PAGE_CACHE_TTL_MS,
  );
  if (cached) return cached;
  const result = await searchSeasonWorks(catalog, season, after);
  await writeWorkCache(url, result, PUBLIC_SEASON_PAGE_CACHE_TTL_MS);
  return result;
}

const TITLE_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;

export function titleSearchCacheUrl(
  title: string,
  after: string | null,
): string {
  const key = encodeURIComponent(title.trim().toLowerCase());
  const cursor = after ? `?after=${encodeURIComponent(after)}` : "";
  return workCacheUrl(`title-search/${key}${cursor}`);
}

/** タイトル検索の結果。別名で差し込んだ作品は D1 の行から作るので media が無く、視聴者数も欠けうる。 */
type TitleSearchWork = AnnictWorkFields & {
  state: null;
  media?: string;
  watchersCount: number | null;
};

type TitleSearchPage = Omit<WorksPage, "works"> & { works: TitleSearchWork[] };

async function findAliasWorkIds(
  repo: WorksRepository,
  title: string,
): Promise<Set<number>> {
  try {
    return new Set(
      await repo.findWorkIdsByTitleAlias(normalizeSearchText(title)),
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "warn",
        event: "title_alias_lookup_failed",
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return new Set();
  }
}

// 別名で一致した作品のうち Annict の結果に無いものは、外部サブリクエストを
// 増やさないよう Annict に問い合わせず annict_works（D1）の行から作る。
// 行が無い作品は差し込まない。
async function aliasWorksFromCache(
  repo: WorksRepository,
  ids: number[],
): Promise<TitleSearchWork[]> {
  if (ids.length === 0) return [];
  const rows = await repo.getAnnictWorksByIds(ids.slice(0, 90));
  return rows
    .flatMap((row) =>
      row.nodeId == null
        ? []
        : [
            {
              annictWorkId: row.annictWorkId,
              nodeId: row.nodeId,
              state: null,
              title: row.title,
              titleKana: row.titleKana,
              titleEn: row.titleEn,
              seasonName: row.seasonName,
              seasonYear: row.seasonYear,
              imageUrl: row.imageUrl,
              malAnimeId: row.malAnimeId,
              watchersCount: row.watchersCount,
            },
          ],
    )
    .toSorted((a, b) => (b.watchersCount ?? -1) - (a.watchersCount ?? -1));
}

/**
 * 1 ページ目では別名（略称・俗称）で一致した作品を先頭に差し込む。2 ページ目以降では
 * 1 ページ目に差し込める作品を除き、ページをまたいで同じ作品が並ばないようにする（issue #791）。
 */
export async function searchTitleWorks(
  catalog: AnnictWorkCatalog,
  repo: WorksRepository,
  title: string,
  after: string | null,
): Promise<TitleSearchPage> {
  const [page, aliasIds] = await Promise.all([
    searchTitleWorksPage(catalog, title, after),
    findAliasWorkIds(repo, title),
  ]);
  const rank = (works: TitleSearchWork[]) =>
    rankTitleSearchWorks(works, title, new Date(), aliasIds);
  if (aliasIds.size === 0) return { ...page, works: rank(page.works) };

  if (after) {
    const injectable = await aliasWorksFromCache(
      repo,
      page.works.map((w) => w.annictWorkId).filter((id) => aliasIds.has(id)),
    );
    const injectedIds = new Set(injectable.map((w) => w.annictWorkId));
    return {
      ...page,
      works: rank(page.works.filter((w) => !injectedIds.has(w.annictWorkId))),
    };
  }
  const inPage = new Set(page.works.map((w) => w.annictWorkId));
  const injected = await aliasWorksFromCache(
    repo,
    [...aliasIds].filter((id) => !inPage.has(id)),
  );
  return { ...page, works: rank([...injected, ...page.works]) };
}

// 別名の差し込みはキャッシュに入れない。差し込む作品は D1 の行のコピーなので、
// キャッシュすると作品詳細で D1 を更新した後も古い値が残り、検索のたびに
// attachResolvedImages が D1 へ書き戻してしまう。
async function searchTitleWorksPage(
  catalog: AnnictWorkCatalog,
  title: string,
  after: string | null,
): Promise<WorksPage> {
  const url = titleSearchCacheUrl(title, after);
  const cached = await readWorkCache<WorksPage>(url, TITLE_SEARCH_CACHE_TTL_MS);
  if (cached) return cached;
  const page = await catalog.searchByTitle(title, after, {
    orderByWatchersCount: true,
  });
  await writeWorkCache(url, page, TITLE_SEARCH_CACHE_TTL_MS);
  return page;
}

const SHARED_WORK_DETAIL_CACHE_TTL_MS = 60 * 60 * 1000;

export function sharedWorkDetailCacheUrl(annictWorkId: number): string {
  return workCacheUrl(`work-detail/${annictWorkId}`);
}

/** onFetched はキャッシュでなく Annict から取ったときだけ呼ぶ。 */
export async function fetchWorkDetail(
  catalog: AnnictWorkCatalog,
  annictWorkId: number,
  onFetched: (detail: AnnictWorkDetail) => Promise<void> = async () => {},
): Promise<AnnictWorkDetail | null> {
  if (catalog.source === "user") {
    const detail = await catalog.fetchWorkDetail(annictWorkId);
    if (detail) await onFetched(detail);
    return detail;
  }

  const url = sharedWorkDetailCacheUrl(annictWorkId);
  const cached = await readWorkCache<AnnictWorkDetail>(
    url,
    SHARED_WORK_DETAIL_CACHE_TTL_MS,
  );
  if (cached) return cached;
  const detail = await catalog.fetchWorkDetail(annictWorkId);
  if (detail) {
    await onFetched(detail);
    await writeWorkCache(
      url,
      { ...detail, state: null },
      SHARED_WORK_DETAIL_CACHE_TTL_MS,
    );
  }
  return detail;
}

/**
 * 作品詳細の twitterHashtag を別名として残す。作品詳細はもともと取っているので、
 * 別名のために Annict へのサブリクエストは増やさない（issue #791）。
 */
export async function recordHashtagAlias(
  repo: WorksRepository,
  detail: Pick<AnnictWorkDetail, "annictWorkId" | "twitterHashtag">,
): Promise<void> {
  try {
    await repo.replaceHashtagAlias(
      detail.annictWorkId,
      hashtagToAlias(detail.twitterHashtag),
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "warn",
        event: "title_alias_upsert_failed",
        annictWorkId: detail.annictWorkId,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}

/** 検索結果（Annict から取得）と D1 キャッシュの行のどちらからも作る。キャッシュには media が無い。 */
export type SearchWorkWithResolved = AnnictWorkFields & {
  media?: string;
  watchersCount: number | null;
  resolvedImageUrl: string | null;
  hostedImageUrl: string | null;
  genres: string[] | null;
};

type CacheableWork = AnnictWorkFields & { watchersCount: number | null };

export type WithResolvedImages<T extends CacheableWork> = T & {
  resolvedImageUrl: string | null;
  hostedImageUrl: string | null;
  genres: string[] | null;
};

export async function attachResolvedImages<T extends CacheableWork>(
  repo: WorksRepository,
  works: T[],
  requestUrl: string,
): Promise<WithResolvedImages<T>[]> {
  if (works.length === 0) return [];

  // getAnnictWorksByIds は inArray（= id 1 個につきバインド変数 1 個）なので、
  // シーズン全件（数百件）でも D1 の 100 変数上限を超えないようチャンクして引く。
  const ID_CHUNK = 90;
  const ids = works.map((w) => w.annictWorkId);
  const cached: Awaited<ReturnType<WorksRepository["getAnnictWorksByIds"]>> =
    [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    cached.push(
      ...(await repo.getAnnictWorksByIds(ids.slice(i, i + ID_CHUNK))),
    );
  }
  const cachedById = new Map(cached.map((w) => [w.annictWorkId, w]));

  const fallbackTargets: {
    annictWorkId: number;
    malAnimeId: number | null;
    kitsuAnimeId: number | null;
  }[] = [];
  const enriched: WithResolvedImages<T>[] = works.map((w) => {
    const c0 = cachedById.get(w.annictWorkId);
    if (
      (w.malAnimeId != null || c0?.kitsuAnimeId != null) &&
      !c0?.imageSource &&
      isPlaceholderImageUrl(w.imageUrl)
    ) {
      fallbackTargets.push({
        annictWorkId: w.annictWorkId,
        malAnimeId: w.malAnimeId,
        kitsuAnimeId: c0?.kitsuAnimeId ?? null,
      });
    }
    return {
      ...w,
      resolvedImageUrl: c0?.resolvedImageUrl ?? null,
      genres: c0?.genres ?? null,
      hostedImageUrl: workImageUrl(requestUrl, w.annictWorkId),
    };
  });

  const now = new Date();
  const upsertFailedIds = new Set<number>();
  const logUpsertFailed = (annictWorkId: number, err: unknown) =>
    console.error(
      JSON.stringify({
        level: "warn",
        event: "work_cache_upsert_failed",
        annictWorkId,
        error: err instanceof Error ? err.message : String(err),
      }),
    );

  const rows = works.flatMap((w) => {
    if (!w.title?.trim()) {
      upsertFailedIds.add(w.annictWorkId);
      logUpsertFailed(w.annictWorkId, new Error("empty title"));
      return [];
    }
    return [
      {
        annictWorkId: w.annictWorkId,
        nodeId: w.nodeId,
        malAnimeId: w.malAnimeId,
        title: w.title,
        titleKana: w.titleKana,
        titleEn: w.titleEn,
        seasonName: w.seasonName,
        seasonYear: w.seasonYear,
        imageUrl: w.imageUrl,
        watchersCount: w.watchersCount ?? null,
        updatedAt: now,
      },
    ];
  });
  const dedupedRows = [
    ...new Map(rows.map((r) => [r.annictWorkId, r])).values(),
  ].filter((r) => !isUnchangedCachedWork(r, cachedById.get(r.annictWorkId)));
  try {
    await repo.upsertAnnictWorks(dedupedRows);
  } catch {
    // batch は原子的なので 1 件の不正行で全体が失敗する。正常な作品だけでも
    // キャッシュされるよう、行ごとの upsert にフォールバックする。
    for (const row of dedupedRows) {
      try {
        await repo.upsertAnnictWork(row);
      } catch (err) {
        upsertFailedIds.add(row.annictWorkId);
        logUpsertFailed(row.annictWorkId, err);
      }
    }
  }

  for (const w of enriched) {
    if (upsertFailedIds.has(w.annictWorkId)) w.hostedImageUrl = null;
  }

  if (fallbackTargets.length > 0) {
    try {
      const resolved = await resolveImagesViaKitsu(fallbackTargets);
      const hits = resolved.filter((r) => r.kind === "hit");
      const hitById = new Map(hits.map((r) => [r.annictWorkId, r]));
      const resolvedAt = new Date();
      const persistable = hits.filter(
        (r) => !upsertFailedIds.has(r.annictWorkId),
      );
      try {
        await repo.updateResolvedImages(
          persistable.map((r) => ({
            annictWorkId: r.annictWorkId,
            resolvedImageUrl: r.resolvedImageUrl,
            imageSource: r.imageSource,
            resolvedAt,
          })),
        );
      } catch (err) {
        console.error(
          JSON.stringify({
            level: "warn",
            event: "image_fallback_persist_failed",
            count: persistable.length,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      }
      for (const w of enriched) {
        const r = hitById.get(w.annictWorkId);
        if (r) w.resolvedImageUrl = r.resolvedImageUrl;
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "warn",
          event: "image_fallback_inline_resolve_failed",
          count: fallbackTargets.length,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }

  return enriched;
}
