import type { RefObject } from "react";
import type { ViewInstance } from "react-native";
import type { SnapshotItem } from "@mobile/features/tier-lists/components/TierBoardSnapshot";

const SNAPSHOT_WAIT_MAX_MS = 5000;

/**
 * 共有 URL 発行フロー（保存 → トークン発行 → URL をユーザーへ届ける）。
 * try/finally を含むため React Compiler が最適化できず、画面側に置くと
 * コンポーネント全体の自動メモ化が効かなくなる。モジュール関数として
 * 切り出す（features/auth/useSignOut.ts と同じ形。issue #730）。
 */
export async function shareTierListViaUrl({
  beginShare,
  cancelShare,
  setIsSharing,
  createShareUrl,
  presentShareUrl,
  onFailure,
}: {
  beginShare: () => void;
  cancelShare: () => void;
  setIsSharing: (sharing: boolean) => void;
  createShareUrl: () => Promise<string>;
  presentShareUrl: (url: string) => Promise<unknown>;
  onFailure: () => void;
}): Promise<void> {
  beginShare();
  setIsSharing(true);
  try {
    const url = await createShareUrl();
    await presentShareUrl(url);
  } catch {
    cancelShare();
    onFailure();
  } finally {
    setIsSharing(false);
  }
}

export async function withRenderedTierSnapshot<TItem, T>({
  saveBoard,
  mapItem,
  snapshotReadyRef,
  snapshotRef,
  setSnapshotItems,
  setIsSharing,
  renderFailedMessage,
  run,
}: {
  saveBoard: () => Promise<{ items: TItem[] }>;
  mapItem: (item: TItem) => SnapshotItem;
  snapshotReadyRef: RefObject<(() => void) | null>;
  snapshotRef: RefObject<ViewInstance | null>;
  setSnapshotItems: (items: SnapshotItem[] | null) => void;
  setIsSharing: (sharing: boolean) => void;
  renderFailedMessage: string;
  run: () => Promise<T>;
}): Promise<T> {
  setIsSharing(true);
  try {
    const savedData = await saveBoard();
    const snapshotReady = new Promise<void>((resolve) => {
      snapshotReadyRef.current = resolve;
    });
    setSnapshotItems(savedData.items.map(mapItem));
    await Promise.race([
      snapshotReady,
      new Promise((resolve) => setTimeout(resolve, SNAPSHOT_WAIT_MAX_MS)),
    ]);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (!snapshotRef.current) {
      throw new Error(renderFailedMessage);
    }
    return await run();
  } finally {
    setSnapshotItems(null);
    setIsSharing(false);
  }
}
