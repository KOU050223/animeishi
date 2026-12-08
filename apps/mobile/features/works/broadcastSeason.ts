const SEASON_RANK: Record<string, number> = {
  winter: 0,
  spring: 1,
  summer: 2,
  autumn: 3,
  fall: 3,
};

export type BroadcastSeasonEntry = {
  seasonYear: number | null;
  seasonName?: string | null | undefined;
};

function broadcastSeasonRank(
  seasonName: string | null | undefined,
): number | null {
  if (seasonName == null) return null;
  const season = seasonName.includes("-")
    ? seasonName.split("-")[1]
    : seasonName;
  return SEASON_RANK[season?.toLowerCase() ?? ""] ?? null;
}

export function compareBroadcastSeason(
  a: BroadcastSeasonEntry,
  b: BroadcastSeasonEntry,
  order: "asc" | "desc",
): number {
  const ay = a.seasonYear ?? Number.NEGATIVE_INFINITY;
  const by = b.seasonYear ?? Number.NEGATIVE_INFINITY;
  if (ay !== by) return order === "asc" ? ay - by : by - ay;
  const as = broadcastSeasonRank(a.seasonName);
  const bs = broadcastSeasonRank(b.seasonName);
  if (as == null && bs == null) return 0;
  if (as == null) return 1;
  if (bs == null) return -1;
  return order === "asc" ? as - bs : bs - as;
}
