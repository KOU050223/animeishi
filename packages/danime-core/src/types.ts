export const DANIME_EXTRACT_SCHEMA_VERSION = 1;

export type DanimeExtractedWork = {
  /** dアニメ側の workId。カードから取れない場合は `title:<タイトル>` の疑似キー。 */
  workId: string;
  title: string;
  partIds: string[];
};

export type DanimeExtractedEpisode = {
  partId: string;
  /** 話カードの .watched。同じ partId の重複カードは OR で集約する。 */
  watched: boolean;
  /** 話数表記（「第1話」「#1」等）。 */
  label: string;
  /** サブタイトル。dアニメ側は長いタイトルを先頭で切ることがある。 */
  subtitle: string;
};

export type DanimeExtractedLists = {
  schemaVersion: typeof DANIME_EXTRACT_SCHEMA_VERSION;
  completed: DanimeExtractedWork[];
  history: DanimeExtractedWork[];
  extractElapsedMs?: number;
  episodes?: Record<string, DanimeExtractedEpisode[]> | undefined;
  episodeFetchFailures?: number;
};

export type DanimeExtractMessage =
  | { type: "animeishi:danime-extract"; payload: DanimeExtractedLists }
  | { type: "animeishi:danime-extract-error"; message: string };

export type DanimeMatchItem = {
  danimeWorkId: string;
  title: string;
  targetState: "WATCHED" | "WATCHING";
  status: "exact" | "candidates" | "none" | "pending";
  work: DanimeAnnictWork | null;
  candidates: DanimeAnnictWork[];
};

export type DanimeAnnictWork = {
  annictWorkId: number;
  nodeId: string | null;
  title: string;
  titleKana: string | null;
  titleEn: string | null;
  seasonName: string | null;
  seasonYear: number | null;
  imageUrl: string | null;
  malAnimeId: number | null;
};
