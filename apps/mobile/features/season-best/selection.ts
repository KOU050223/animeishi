import { SEASON_BEST_MAX_WORKS } from "@animeishi/shared";

/** 保存済みならその選択、なければ評価から出した候補を初期の選択にする。 */
export function initialSeasonBestSelection(data: {
  works: readonly { annictWorkId: number }[];
  suggestedAnnictWorkIds: readonly number[];
  saved: { annictWorkIds: readonly number[] } | null;
}): number[] {
  const selectable = new Set(data.works.map((work) => work.annictWorkId));
  const source = data.saved?.annictWorkIds ?? data.suggestedAnnictWorkIds;
  return source.filter((id) => selectable.has(id));
}

/** 選択済みなら外し、未選択なら末尾（次の順位）に足す。上限に達していれば何もしない。 */
export function toggleSeasonBestSelection(
  selection: readonly number[],
  annictWorkId: number,
): number[] {
  if (selection.includes(annictWorkId)) {
    return selection.filter((id) => id !== annictWorkId);
  }
  if (selection.length >= SEASON_BEST_MAX_WORKS) return [...selection];
  return [...selection, annictWorkId];
}

export function buildSeasonBestShareUrl(
  shareToken: string,
  webBaseUrl: string,
): string {
  return `${webBaseUrl.replace(/\/+$/, "")}/share/season-bests/${encodeURIComponent(shareToken)}`;
}
