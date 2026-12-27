import type { DrizzleDb } from "@api/db/client";
import { publicMeishiSnapshotKey } from "../me/service";
import { findUserById } from "../users/repository";

export const EXCHANGE_CARD_SNAPSHOT_KEY_PREFIX = "exchange-card-snapshots/";

function exchangeCardSnapshotKey(ownerId: string): string {
  return `${EXCHANGE_CARD_SNAPSHOT_KEY_PREFIX}${ownerId}/${crypto.randomUUID()}.png`;
}

export async function copyPublicCardSnapshot(
  db: DrizzleDb,
  avatars: R2Bucket,
  ownerId: string,
  friendId: string,
): Promise<string | null> {
  try {
    const sourceUser = await findUserById(db, friendId);
    // 交換が成り立つ相手なので「交換した相手だけ」の名刺も写してよい
    if (!sourceUser || sourceUser.meishiVisibility === "private") return null;
    const source = await avatars.get(publicMeishiSnapshotKey(friendId));
    if (!source) return null;
    const key = exchangeCardSnapshotKey(ownerId);
    await avatars.put(key, await source.arrayBuffer(), {
      httpMetadata: { contentType: "image/png" },
    });
    return key;
  } catch (error) {
    console.error("交換当時の名刺コピーの保存に失敗しました", error);
    return null;
  }
}
