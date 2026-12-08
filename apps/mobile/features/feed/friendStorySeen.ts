import AsyncStorage from "@react-native-async-storage/async-storage";

const storageKey = (viewerUserId: string) =>
  `friend-watch-stories:seen:v1:${viewerUserId}`;

export type StorySeenMap = Record<string, number>;

export async function loadStorySeenMap(
  viewerUserId: string,
): Promise<StorySeenMap> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(viewerUserId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const map: StorySeenMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        map[key] = value;
      }
    }
    return map;
  } catch {
    return {};
  }
}

export async function markStorySeen(
  viewerUserId: string,
  friendUserId: string,
  latestActivityId: number,
): Promise<StorySeenMap> {
  const map = await loadStorySeenMap(viewerUserId);
  if ((map[friendUserId] ?? 0) >= latestActivityId) return map;
  const next = { ...map, [friendUserId]: latestActivityId };
  try {
    await AsyncStorage.setItem(storageKey(viewerUserId), JSON.stringify(next));
  } catch {}
  return next;
}

export function isFriendUnread(
  friend: { actor: { userId: string }; items: { id: number }[] },
  seenMap: StorySeenMap,
): boolean {
  const latestId = Math.max(...friend.items.map((item) => item.id));
  return latestId > (seenMap[friend.actor.userId] ?? 0);
}
