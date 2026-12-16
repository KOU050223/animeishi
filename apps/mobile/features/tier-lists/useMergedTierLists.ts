import { featureFlags } from "@mobile/lib/featureFlags";
import { useMyTierLists } from "./useTierList";

import type { TranslationKey } from "@mobile/lib/i18n/keys";

export type TierListKind = "season" | "character" | "custom";

export const TIER_KIND_LABELS: Record<TierListKind, TranslationKey> = {
  season: "シーズン",
  character: "キャラ",
  custom: "自由",
};

export function isTierListKindEnabled(kind: TierListKind): boolean {
  if (kind === "character") return featureFlags.characterTierList;
  if (kind === "custom") return featureFlags.customTierList;
  return true;
}

export type MergedTierListItem = {
  key: string;
  kind: TierListKind;
  id: number;
  season: string | null;
  annictWorkId: number | null;
  title: string;
  itemCount: number;
  shared: boolean;
  isPublic: boolean;
  updatedAt: string;
};

export function useMergedTierLists() {
  const lists = useMyTierLists();

  const items: MergedTierListItem[] = (lists.data ?? [])
    .filter((l) => isTierListKindEnabled(l.kind))
    .map((l) => ({
      key: `${l.kind}-${l.id}`,
      kind: l.kind,
      id: l.id,
      season: l.season,
      annictWorkId: l.annictWorkId,
      title: l.title,
      itemCount: l.itemCount,
      shared: l.shareToken != null,
      isPublic: l.isPublic,
      updatedAt: String(l.updatedAt),
    }))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

  return { items, isLoading: lists.isLoading, isError: lists.isError };
}
