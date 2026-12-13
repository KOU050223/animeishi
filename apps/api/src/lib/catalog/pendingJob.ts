import { isD1InternalError, withD1InternalErrorRetry } from "@api/lib/d1/retry";

/**
 * cron で未解決の作品をまとめて外部 API から解決し、D1 に書き戻す処理の骨格。
 * 取得前に試行済みの印を付け（失敗しても次の cron まで同じ作品を叩かない）、
 * D1 の一時的な内部エラーは再試行し、それでも駄目なら次回の cron に先送りする。
 */
export type PendingCatalogJob<
  Target extends { annictWorkId: number },
  Result,
> = {
  /** ログのイベント名の接頭辞（`<prefix>_deferred` など）。 */
  eventPrefix: string;
  loadTargets: { stage: string; run: () => Promise<Target[]> };
  markAttempted: {
    stage: string;
    run: (annictWorkIds: number[]) => Promise<void>;
  };
  resolve: (targets: Target[]) => Promise<Iterable<readonly [number, Result]>>;
  /**
   * 書き戻す処理。解決できなかった（次回また試す）結果には null を返す。
   * resolvedAt はバッチの解決が終わった時刻で、全作品に同じ値を使う。
   */
  persist: (
    annictWorkId: number,
    result: Result,
    resolvedAt: Date,
  ) => (() => Promise<unknown>) | null;
};

export async function runPendingCatalogJob<
  Target extends { annictWorkId: number },
  Result,
>(job: PendingCatalogJob<Target, Result>): Promise<number> {
  const warn = (event: string, fields: Record<string, unknown>, err: unknown) =>
    console.error(
      JSON.stringify({
        level: "warn",
        event: `${job.eventPrefix}_${event}`,
        ...fields,
        error: err instanceof Error ? err.message : String(err),
      }),
    );

  let targets: Target[];
  try {
    targets = await withD1InternalErrorRetry(job.loadTargets.run);
  } catch (err) {
    if (!isD1InternalError(err)) throw err;
    warn("deferred", { stage: job.loadTargets.stage }, err);
    return 0;
  }
  if (targets.length === 0) return 0;

  try {
    await withD1InternalErrorRetry(() =>
      job.markAttempted.run(targets.map((t) => t.annictWorkId)),
    );
  } catch (err) {
    if (!isD1InternalError(err)) throw err;
    warn("deferred", { stage: job.markAttempted.stage }, err);
    return 0;
  }

  let results: (readonly [number, Result])[];
  try {
    results = [...(await job.resolve(targets))];
  } catch (err) {
    warn("resolve_failed", { count: targets.length }, err);
    return 0;
  }

  const resolvedAt = new Date();
  let persisted = 0;
  for (const [annictWorkId, result] of results) {
    try {
      const write = job.persist(annictWorkId, result, resolvedAt);
      if (!write) continue;
      await withD1InternalErrorRetry(write);
      persisted++;
    } catch (err) {
      warn("persist_failed", { annictWorkId }, err);
    }
  }
  return persisted;
}
