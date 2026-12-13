import type { ActivityFeedItem } from "@mobile/features/feed/useActivityFeed";

export const ACTIVITY_GROUP_GAP_MS = 5 * 60 * 1000;
export const ACTIVITY_GROUP_MIN_ITEMS = 3;

export type ActivityFeedEntry =
  | { kind: "item"; key: string; item: ActivityFeedItem }
  | { kind: "group"; key: string; items: ActivityFeedItem[] };

function groupKeyOf(item: ActivityFeedItem): string | null {
  if (item.type !== "watch_status") return null;
  const state = item.meta?.state;
  return `${item.actor.userId}:${typeof state === "string" ? state : ""}`;
}

export function groupActivityItems(
  items: ActivityFeedItem[],
): ActivityFeedEntry[] {
  const entries: ActivityFeedEntry[] = [];
  let run: ActivityFeedItem[] = [];

  const flush = () => {
    const first = run[0];
    if (run.length >= ACTIVITY_GROUP_MIN_ITEMS && first) {
      entries.push({ kind: "group", key: `group-${first.id}`, items: run });
    } else {
      for (const item of run) {
        entries.push({ kind: "item", key: `item-${item.id}`, item });
      }
    }
    run = [];
  };

  for (const item of items) {
    const key = groupKeyOf(item);
    const prev = run[run.length - 1];
    const continues =
      key !== null &&
      prev !== undefined &&
      groupKeyOf(prev) === key &&
      Math.abs(
        new Date(prev.createdAt).getTime() - new Date(item.createdAt).getTime(),
      ) <= ACTIVITY_GROUP_GAP_MS;

    if (!continues) flush();
    if (key === null) {
      entries.push({ kind: "item", key: `item-${item.id}`, item });
    } else {
      run.push(item);
    }
  }
  flush();

  return entries;
}
