import type { PublicWorkListItem } from "@mobile/features/work-lists/useWorkLists";
import type { PublicTierListItem } from "@mobile/features/tier-lists/usePublicTierLists";
import type { PublicUserItem } from "@mobile/features/users/usePublicUsers";
import type { DiscoverSort } from "./DiscoverHeader";

export type DiscoverAllItem =
  | { kind: "work-list"; key: string; item: PublicWorkListItem }
  | { kind: "tier-list"; key: string; item: PublicTierListItem }
  | { kind: "user"; key: string; item: PublicUserItem };

function parseTimestamp(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export function mergeDiscoverItems(
  workLists: readonly PublicWorkListItem[],
  tierLists: readonly PublicTierListItem[],
  users: readonly PublicUserItem[],
  sort: DiscoverSort,
): DiscoverAllItem[] {
  const combined: DiscoverAllItem[] = [
    ...workLists.map((item) => ({
      kind: "work-list" as const,
      key: `work-list-${item.id}`,
      item,
    })),
    ...tierLists.map((item) => ({
      kind: "tier-list" as const,
      key: `tier-list-${item.kind}-${item.id}`,
      item,
    })),
    ...users.map((item) => ({
      kind: "user" as const,
      key: `user-${item.id}`,
      item,
    })),
  ];

  return combined.sort((a, b) => {
    if (sort === "likes") {
      const likeDiff = b.item.likeCount - a.item.likeCount;
      if (likeDiff !== 0) return likeDiff;
    }
    const timeDiff =
      parseTimestamp(b.item.createdAt) - parseTimestamp(a.item.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return a.key.localeCompare(b.key);
  });
}

export function sumDiscoverTotalCounts(
  counts: readonly (number | null)[],
): number | null {
  const resolved = counts.filter((c): c is number => c !== null);
  if (resolved.length === 0) return null;
  return resolved.reduce((acc, n) => acc + n, 0);
}
