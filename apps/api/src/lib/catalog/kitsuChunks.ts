/** Kitsu の filter[id] / filter[externalId] に 1 リクエストで渡す件数（page[limit] の上限と同じ）。 */
export const KITSU_BATCH_SIZE = 20;

export type KitsuChunkResult<V> = {
  hits: [number, V][];
  /** false なら、hits に無い ID は「無い」ではなく「分からない」。 */
  complete: boolean;
};

/**
 * ID を KITSU_BATCH_SIZE ずつに分けて並行に取得し、結果をまとめる。
 * 取得し切れなかったチャンクの ID のうち hits に無いものを unresolved に入れる。
 */
export async function fetchKitsuInChunks<V>(
  ids: number[],
  fetchChunk: (chunk: number[]) => Promise<KitsuChunkResult<V>>,
): Promise<{ hits: Map<number, V>; unresolved: Set<number> }> {
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += KITSU_BATCH_SIZE) {
    chunks.push(ids.slice(i, i + KITSU_BATCH_SIZE));
  }
  const results = await Promise.all(chunks.map(fetchChunk));

  const hits = new Map<number, V>();
  const unresolved = new Set<number>();
  for (const [index, chunkResult] of results.entries()) {
    for (const [id, value] of chunkResult.hits) hits.set(id, value);
    if (!chunkResult.complete) {
      for (const id of chunks[index] ?? []) {
        if (!hits.has(id)) unresolved.add(id);
      }
    }
  }
  return { hits, unresolved };
}
