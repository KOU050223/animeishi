import type { TFunction } from "i18next";
import type { WorkEpisode } from "@mobile/features/works/useWorkEpisodes";

export function episodeLabel(episode: WorkEpisode, t: TFunction): string {
  if (episode.numberText) return episode.numberText;
  if (episode.number != null)
    return t("第{{count}}話", { count: episode.number });
  return t("第{{count}}話", { count: episode.sortNumber });
}
