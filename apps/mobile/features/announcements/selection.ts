import type { Announcement, SeenAnnouncementIds } from "./types";

// 記録が際限なく増えないよう、新しい ID から残す数
const MAX_SEEN_IDS = 200;

export type AnnouncementSelection = {
  unseen: Announcement[];
  /** 保存し直す既読 ID。保存しなくてよいときは null */
  seenToSave: number[] | null;
};

export function selectUnseenAnnouncements(
  fetched: readonly Announcement[],
  seen: SeenAnnouncementIds,
): AnnouncementSelection {
  // 読み出せないときは、既存の記録を上書きせずお知らせも出さない
  if (seen.status === "unreadable") return { unseen: [], seenToSave: null };
  // 初めての端末では、いま公開中のものを出さずに既読にする
  if (seen.status === "none") {
    return {
      unseen: [],
      seenToSave: trimSeenIds(fetched.map((a) => a.id)),
    };
  }
  return {
    unseen: fetched.filter((a) => !seen.ids.has(a.id)),
    seenToSave: null,
  };
}

export function markAnnouncementSeen(
  seenIds: Iterable<number>,
  id: number,
): number[] {
  return trimSeenIds([...seenIds, id]);
}

function trimSeenIds(ids: readonly number[]): number[] {
  return [...new Set(ids)].sort((a, b) => a - b).slice(-MAX_SEEN_IDS);
}

export function localizeAnnouncement(
  announcement: Announcement,
  language: string,
): { title: string; body: string } {
  const { titleEn, bodyEn } = announcement;
  if (language.startsWith("en") && titleEn && bodyEn) {
    return { title: titleEn, body: bodyEn };
  }
  return { title: announcement.titleJa, body: announcement.bodyJa };
}
