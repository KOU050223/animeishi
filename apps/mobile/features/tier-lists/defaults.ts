import type { TierRow } from "./types";

export const DEFAULT_TIERS: TierRow[] = [
  { key: "0", label: "S", color: "#ff0000" },
  { key: "1", label: "A", color: "#ff8000" },
  { key: "2", label: "B", color: "#ffff00" },
  { key: "3", label: "C", color: "#00ff00" },
  { key: "4", label: "D", color: "#0000ff" },
];

export const MIN_TIER_COUNT = 1;
export const MAX_TIER_COUNT = 12;

export const UNASSIGNED_LABEL = "未分類";

export function defaultTierListTitle(season: string): string {
  const [year, name] = season.split("-");
  const jp: Record<string, string> = {
    winter: "冬",
    spring: "春",
    summer: "夏",
    autumn: "秋",
  };
  return `${year}年${jp[name ?? ""] ?? ""}アニメ Tier`;
}

export function defaultCharacterTierListTitle(
  workTitle?: string | null,
): string {
  const TITLE_MAX_LENGTH = 50;
  const title = workTitle
    ? `${workTitle} キャラクターTier`
    : "キャラクター Tier 表";
  return title.length > TITLE_MAX_LENGTH
    ? title.slice(0, TITLE_MAX_LENGTH)
    : title;
}
