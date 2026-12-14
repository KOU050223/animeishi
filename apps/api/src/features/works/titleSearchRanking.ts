import { normalizeSearchText } from "@animeishi/shared";
import {
  currentAnnictSeason,
  type AnnictCatalogEntry,
} from "@api/lib/annict/client";

type RankableWork = Pick<
  AnnictCatalogEntry,
  "annictWorkId" | "title" | "titleKana" | "titleEn" | "seasonName"
>;

function isExactTitleMatch(work: RankableWork, normalizedQuery: string) {
  return [work.title, work.titleKana, work.titleEn].some(
    (t) => t != null && normalizeSearchText(t) === normalizedQuery,
  );
}

/**
 * タイトル検索の 1 ページを「完全一致・別名で一致 ＞ 今期放送中 ＞ 受け取った順（視聴者数順）」に
 * 並べ替える。ページをまたいだ並べ替えはしない（issue #792, #791）。
 */
export function rankTitleSearchWorks<T extends RankableWork>(
  works: T[],
  query: string,
  now: Date = new Date(),
  aliasWorkIds: ReadonlySet<number> = new Set(),
): T[] {
  const normalizedQuery = normalizeSearchText(query);
  const season = currentAnnictSeason(now);
  const rank = (work: T) =>
    aliasWorkIds.has(work.annictWorkId) ||
    isExactTitleMatch(work, normalizedQuery)
      ? 0
      : work.seasonName === season
        ? 1
        : 2;
  return works
    .map((work) => ({ work, rank: rank(work) }))
    .toSorted((a, b) => a.rank - b.rank)
    .map(({ work }) => work);
}
