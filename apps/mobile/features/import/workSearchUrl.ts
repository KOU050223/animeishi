const DANIME_WORK_SEARCH_URL =
  "https://animestore.docomo.ne.jp/animestore/sch_pc";

export function buildDanimeWorkSearchUrl(title: string): string {
  return `${DANIME_WORK_SEARCH_URL}?searchKey=${encodeURIComponent(title)}`;
}
