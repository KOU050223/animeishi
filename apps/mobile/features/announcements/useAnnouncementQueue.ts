import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchAnnouncements } from "./fetchAnnouncements";
import { loadSeenAnnouncementIds, saveSeenAnnouncementIds } from "./seenStore";
import { markAnnouncementSeen, selectUnseenAnnouncements } from "./selection";
import type { Announcement } from "./types";

async function loadUnseen(): Promise<Announcement[]> {
  const fetched = await fetchAnnouncements();
  const seen = await loadSeenAnnouncementIds();
  const { unseen, seenToSave } = selectUnseenAnnouncements(fetched, seen);
  if (seenToSave) await saveSeenAnnouncementIds(seenToSave);
  return unseen;
}

async function markSeen(id: number): Promise<void> {
  const seen = await loadSeenAnnouncementIds();
  if (seen.status === "unreadable") return;
  const ids = seen.status === "loaded" ? seen.ids : [];
  await saveSeenAnnouncementIds(markAnnouncementSeen(ids, id));
}

export function useAnnouncementQueue(): {
  current: Announcement | null;
  dismiss: () => void;
} {
  const [queue, setQueue] = useState<Announcement[]>([]);
  const lastState = useRef<string | null>(AppState.currentState);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      let unseen: Announcement[];
      try {
        unseen = await loadUnseen();
      } catch {
        // オフラインや API の障害では何も出さない（次の起動・復帰で取り直す）
        return;
      }
      if (!mounted || unseen.length === 0) return;
      setQueue((prev) => [
        ...prev,
        ...unseen.filter((a) => !prev.some((p) => p.id === a.id)),
      ]);
    };
    void refresh();
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && lastState.current === "background") {
        void refresh();
      }
      lastState.current = next;
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const current = queue[0] ?? null;
  const dismiss = useCallback(() => {
    if (!current) return;
    void markSeen(current.id);
    setQueue((prev) => prev.filter((a) => a.id !== current.id));
  }, [current]);

  return { current, dismiss };
}
