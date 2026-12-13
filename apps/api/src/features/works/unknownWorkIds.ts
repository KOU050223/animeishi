import type { createDb } from "@api/db/client";
import { worksRepository } from "./repository";

export async function unknownWorkIds(
  db: ReturnType<typeof createDb>,
  annictWorkIds: number[],
): Promise<number[]> {
  // getAnnictWorksByIds は inArray（= id 1 個につきバインド変数 1 個）なので、
  // D1 の 100 変数上限を超えないようチャンクして引く。
  const ID_CHUNK = 90;
  const uniqueIds = [...new Set(annictWorkIds)];
  const worksRepo = worksRepository(db);
  const knownIds = new Set<number>();
  for (let i = 0; i < uniqueIds.length; i += ID_CHUNK) {
    const known = await worksRepo.getAnnictWorksByIds(
      uniqueIds.slice(i, i + ID_CHUNK),
    );
    for (const w of known) knownIds.add(w.annictWorkId);
  }
  return uniqueIds.filter((id) => !knownIds.has(id));
}
