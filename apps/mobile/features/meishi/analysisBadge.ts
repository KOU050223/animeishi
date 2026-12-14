import type { AnalysisBadgeContent, MeishiAnalysisDatum } from "./types";

const GENRE_SEPARATOR = " / ";

export type AnalysisBadgeLines =
  | { kind: "unanalyzed" }
  | { kind: "lines"; primary: string; secondary: string | null };

export function toMeishiAnalysis(
  analysis:
    | { epithet: string | null; recommendedGenres: string[] }
    | null
    | undefined,
): MeishiAnalysisDatum | null | undefined {
  if (analysis === undefined) return undefined;
  if (analysis === null) return null;
  return {
    epithet: analysis.epithet,
    recommendedGenres: analysis.recommendedGenres,
  };
}

// 称号の無い古い結果やジャンルが空の結果でも空のバッジにならないよう、
// 選んだ項目が無いときはもう一方の項目で埋める。
export function analysisBadgeLines(
  content: AnalysisBadgeContent,
  analysis: MeishiAnalysisDatum | null | undefined,
): AnalysisBadgeLines {
  if (!analysis) return { kind: "unanalyzed" };
  const epithet = analysis.epithet?.trim() || null;
  const genres =
    analysis.recommendedGenres.length > 0
      ? analysis.recommendedGenres.join(GENRE_SEPARATOR)
      : null;
  const preferred = content === "genres" ? genres : epithet;
  const other = content === "genres" ? epithet : genres;
  const primary = preferred ?? other;
  if (primary === null) return { kind: "unanalyzed" };
  const secondary =
    content === "epithetAndGenres" && preferred !== null ? other : null;
  return { kind: "lines", primary, secondary };
}
