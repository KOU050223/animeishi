import { WorkflowEntrypoint } from "cloudflare:workers";
import type {
  WorkflowEvent,
  WorkflowStep,
  WorkflowStepConfig,
} from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { createDb } from "@api/db/client";
import type { DrizzleDb } from "@api/db/client";
import { annictRepository } from "@api/features/annict/repository";
import { AnnictTokenDecryptError, decryptToken } from "@api/lib/annict/crypto";
import {
  AnnictApiError,
  AnnictBudgetExhaustedError,
  isPlatformSubrequestLimitMessage,
  createAnnictRecord,
  fetchAnnictWorkEpisodes,
  fetchAnnictWorksEpisodesBatch,
} from "@api/lib/annict/client";
import type {
  AnnictWorkEpisode,
  AnnictWorkEpisodesBatch,
} from "@api/lib/annict/client";
import { worksRepository } from "@api/features/works/repository";
import { episodeRecordsRepository } from "@api/features/episode-records/repository";
import { fetchMissingAnnictWorkRow } from "@api/features/episode-records";
import {
  matchDanimeWorkEpisodes,
  type DanimeExtractedEpisode,
} from "@animeishi/danime-core";
import { episodeImportJobRepository } from "./repository";
import type { DanimeEpisodeJobWorkRef } from "./repository";
import { isRetriableAnnictError } from "@api/lib/annict/retry";
import { countingD1Database, createSubrequestMeter } from "./subrequestBudget";

export type DanimeEpisodeImportWorkflowEnv = {
  DB: D1Database;
  ANNICT_ENCRYPTION_KEY?: string;
  DANIME_EPISODE_IMPORT?: Workflow<DanimeEpisodeImportParams>;
  DANIME_WRITE_INTERVAL_MS?: string;
  DANIME_RATE_LIMIT_WAIT_MS?: string;
  DANIME_TRANSIENT_RETRY_WAIT_MS?: string;
  DANIME_WORKFLOW_STEP_BUDGET?: string;
  DANIME_SUBREQUEST_BUDGET?: string;
  DANIME_D1_SUBREQUEST_BUDGET?: string;
  DANIME_MAX_HANDOFFS?: string;
};

export type DanimeEpisodeImportParams = {
  jobId: string;
  userId: string;
  resumeWorkIndex?: number;
  handoffCount?: number;
};

const EPISODES_BATCH_WORKS = 25;
const WRITE_CHUNK = 8;
// 1 インスタンスが使う Annict fetch 数の自前予算（issue #695）。
// Workers Free のサブリクエスト上限は Workflow インスタンスあたり外部
// fetch 50（D1 等の Cloudflare サービス向けは別枠 1,000）。
// https://developers.cloudflare.com/workflows/reference/limits/
// https://developers.cloudflare.com/workers/platform/limits/#subrequests
// 上限に達すると以降の fetch は全て例外（"Too many subrequests."）になる
// ため、Sentry 送信・障害通知等の余裕分を残して手前で次インスタンスへ
// 引き継ぐ。
const SUBREQUEST_BUDGET_DEFAULT = 40;
// 1 インスタンスが使う D1 問い合わせ数の自前予算（issue #701）。
// Cloudflare 内部サービス向けの上限はインスタンスあたり 1,000（Free）だが、
// 対応付けは作品あたり数クエリを要するため上限ぎりぎりだと引き継ぎの
// 記録自体が失敗し得る。実上限の半分程度で引き継いで余裕を残す。
const D1_SUBREQUEST_BUDGET_DEFAULT = 500;
const HANDOFF_LIMIT_DEFAULT = 500;
// 1 インスタンスのステップ数上限は 1,024（Free プラン）。末尾の
// finalize/begin-writing/finish/handoff と余裕を残して手前で引き継ぐ。
const STEP_BUDGET_DEFAULT = 900;
// createRecord の間隔。Annict のレート制限を避けるため 1 秒強を空ける。
const WRITE_INTERVAL_MS = 1_100;
// 429 を受けたときの待ち時間（Annict のレート窓は分単位）。
const RATE_LIMIT_WAIT_MS = 30_000;
const TRANSIENT_RETRY_WAIT_MS = 5_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// D1 等の Cloudflare 内部サービス向けの上限超過は drizzle-orm が
// DrizzleQueryError（message は SQL 文のみ）に包んで cause に入れて
// 届くため、AnnictApiError 以外は cause を順にたどって判別する
// （issue #701, CodeRabbit #702）。
export function isSubrequestLimitError(err: unknown): boolean {
  for (
    let cur: unknown = err;
    cur != null;
    cur =
      typeof cur === "object" ? (cur as { cause?: unknown }).cause : undefined
  ) {
    if (isPlatformSubrequestLimitMessage(errorMessage(cur))) return true;
  }
  return false;
}

function isSubrequestCapError(err: unknown): boolean {
  return (
    err instanceof AnnictBudgetExhaustedError || isSubrequestLimitError(err)
  );
}

function parseJobWorkEpisodes(episodesJson: string): DanimeExtractedEpisode[] {
  const raw = JSON.parse(episodesJson) as unknown;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (
        e,
      ): e is {
        partId: string;
        watched?: boolean;
        label?: string;
        subtitle?: string;
      } =>
        typeof e === "object" &&
        e !== null &&
        typeof (e as { partId?: unknown }).partId === "string",
    )
    .map((e) => ({
      partId: e.partId,
      watched: e.watched === true,
      label: typeof e.label === "string" ? e.label : "",
      subtitle: typeof e.subtitle === "string" ? e.subtitle : "",
    }));
}

type WriteResult =
  | {
      status: "done";
      record: {
        annictRecordId: number;
        recordNodeId: string;
        createdAt: string;
      };
    }
  | { status: "failed"; error: string };

/**
 * Annict に書いた結果を、ジョブの項目 → ローカルの視聴記録の順で反映する。
 * 逆順だと、視聴記録の保存後に落ちたとき項目が pending のまま残り、
 * 次の書き込みで Annict に同じ記録を二重に作る。
 */
async function settleItemThenMirrorRecord(
  repo: ReturnType<typeof episodeImportJobRepository>,
  recordsRepo: ReturnType<typeof episodeRecordsRepository>,
  jobId: string,
  item: {
    id: number;
    annictWorkId: number;
    annictEpisodeId: number;
    episodeNodeId: string;
  },
  result: WriteResult,
): Promise<void> {
  await repo.finishItem(
    jobId,
    item.id,
    result.status,
    result.status === "failed" ? result.error : undefined,
  );
  if (result.status !== "done") return;
  await recordsRepo.insertRecord({
    annictWorkId: item.annictWorkId,
    annictEpisodeId: item.annictEpisodeId,
    episodeNodeId: item.episodeNodeId,
    annictRecordId: result.record.annictRecordId,
    recordNodeId: result.record.recordNodeId,
    source: "animeishi",
    recordedAt: new Date(result.record.createdAt),
  });
}

export class DanimeEpisodeImportWorkflow extends WorkflowEntrypoint<
  DanimeEpisodeImportWorkflowEnv,
  DanimeEpisodeImportParams
> {
  async run(
    event: Readonly<WorkflowEvent<DanimeEpisodeImportParams>>,
    step: WorkflowStep,
  ): Promise<void> {
    const { jobId, userId } = event.payload;
    const handoffs = event.payload.handoffCount ?? 0;
    const d1Meter = createSubrequestMeter(this.d1SubrequestBudget());
    const db = createDb(
      countingD1Database(this.env.DB, () => d1Meter.record()),
    );
    const repo = episodeImportJobRepository(db);
    let stepCount = 0;
    const doStep = <T>(
      name: string,
      config: WorkflowStepConfig | null,
      fn: () => Promise<T>,
    ): Promise<T> => {
      stepCount += 1;
      // step.do のコールバックは Serializable<T> を要求する。ここで扱う
      // 値は全てシリアライズ可能なので never に落として渡し、呼び出し側
      // では元の T で受ける。
      const cb = fn as () => Promise<never>;
      return config ? step.do(name, config, cb) : step.do(name, cb);
    };
    const overBudget = () => stepCount >= this.stepBudget();

    const fetchMeter = createSubrequestMeter(this.subrequestBudget());
    const countedFetch: typeof fetch = (input, init) => {
      fetchMeter.record();
      return fetch(input, init);
    };
    // 1 ユニットも進めずに引き継ぐと、次のインスタンスも同じ所で引き継ぎ続ける。
    const shouldHandOff = (unitsSoFar: number) =>
      unitsSoFar > 0 && (fetchMeter.exhausted || d1Meter.exhausted);
    let unitsDone = 0;
    let matchIndex: number | null = null;

    try {
      const job = await doStep("load-job", null, async () => {
        await repo.compareAndSetJobInstanceId(jobId, {
          expected: event.instanceId,
          next: event.instanceId,
        });
        return repo.getJob(jobId);
      });
      if (!job) {
        throw new NonRetryableError(`episode import job was deleted: ${jobId}`);
      }
      if (job.status === "completed" || job.status === "failed") return;

      if (job.status === "matching") {
        const refs = await doStep("load-work-refs", null, () =>
          repo.listJobWorkRefs(jobId),
        );
        let i = event.payload.resumeWorkIndex ?? 0;
        let resumeIndex: number | null = null;
        while (i < refs.length) {
          matchIndex = i;
          if (shouldHandOff(unitsDone)) {
            resumeIndex = i;
            break;
          }
          const batchRefs = refs.slice(i, i + EPISODES_BATCH_WORKS);
          const fetched = await doStep(
            `annict-episodes-${i}`,
            { retries: { limit: 2, delay: "10 seconds" } },
            () => this.fetchBatchEpisodes(db, userId, batchRefs, countedFetch),
          );
          if (fetched.budgetExhausted) {
            resumeIndex = i;
            break;
          }
          const episodesByWork = new Map(fetched.entries);
          let j = 0;
          let matchBudgetHit = false;
          for (; j < batchRefs.length && !overBudget(); j++) {
            if (shouldHandOff(unitsDone)) break;
            const matched = await doStep(
              `match-${i + j}`,
              { retries: { limit: 2, delay: "10 seconds" } },
              () =>
                this.matchWork(
                  db,
                  repo,
                  jobId,
                  userId,
                  batchRefs[j]!,
                  episodesByWork,
                  countedFetch,
                ),
            );
            if (matched.budgetExhausted) {
              matchBudgetHit = true;
              break;
            }
            unitsDone += 1;
          }
          i += j;
          if (matchBudgetHit || j < batchRefs.length || overBudget()) {
            resumeIndex = i;
            break;
          }
        }
        if (resumeIndex !== null) {
          await doStep("handoff", null, () =>
            this.createContinuation(repo, jobId, userId, {
              fromInstanceId: event.instanceId,
              resumeWorkIndex: resumeIndex,
              handoffs,
            }),
          );
          return;
        }
        await doStep("finalize-match", null, () =>
          repo.finalizeJobMatchCounts(jobId),
        );
        await doStep("begin-writing", null, () =>
          repo.setJobStatus(jobId, "writing"),
        );
        matchIndex = null;
      }

      let batch = 0;
      while (!overBudget()) {
        const written = await doStep(
          `write-${batch++}`,
          {
            retries: { limit: 2, delay: "30 seconds" },
            timeout: "10 minutes",
          },
          () =>
            this.writeChunk(
              db,
              repo,
              jobId,
              userId,
              countedFetch,
              (processedInChunk) => shouldHandOff(unitsDone + processedInChunk),
            ),
        );
        unitsDone += written.processed;
        if (written.budgetExhausted) {
          await doStep("handoff", null, () =>
            this.createContinuation(repo, jobId, userId, {
              fromInstanceId: event.instanceId,
              handoffs,
            }),
          );
          return;
        }
        if (written.processed === 0) break;
      }
      if (overBudget()) {
        await doStep("handoff", null, () =>
          this.createContinuation(repo, jobId, userId, {
            fromInstanceId: event.instanceId,
            handoffs,
          }),
        );
        return;
      }
      await doStep("finish", null, () => repo.setJobStatus(jobId, "completed"));
    } catch (err) {
      await this.handOffOrMarkFailed(err, repo, jobId, userId, {
        fromInstanceId: event.instanceId,
        handoffs,
        ...(matchIndex == null ? {} : { resumeWorkIndex: matchIndex }),
      });
    }
  }

  /**
   * ステップの外で上限に達したとき（ステップ内の検知をすり抜けた例外）も、
   * 失敗にせず次のインスタンスへ引き継ぐ。引き継げなければ失敗として記録し直す。
   */
  private async handOffOrMarkFailed(
    err: unknown,
    repo: ReturnType<typeof episodeImportJobRepository>,
    jobId: string,
    userId: string,
    continuation: {
      fromInstanceId: string;
      resumeWorkIndex?: number;
      handoffs: number;
    },
  ): Promise<void> {
    if (isSubrequestCapError(err)) {
      try {
        await this.createContinuation(repo, jobId, userId, continuation);
        return;
      } catch {}
    }
    try {
      await repo.setJobStatus(jobId, "failed", errorMessage(err));
    } catch {}
    throw err;
  }

  /**
   * ジョブ所有ユーザーの D1 保存トークンを復号する。
   * step.do の内側からだけ呼ぶ。復号結果をステップの戻り値にしないのは
   * 戻り値がインスタンス状態として永続化されるため（平文を残さない）。
   */
  private async resolveToken(db: DrizzleDb, userId: string): Promise<string> {
    const key = this.env.ANNICT_ENCRYPTION_KEY;
    const row = await annictRepository(db, userId).getAnnictTokenRow();
    if (!key || !row) {
      throw new NonRetryableError(
        "annict token is not stored for the job owner",
      );
    }
    try {
      return await decryptToken(row.encryptedToken, key);
    } catch (err) {
      if (!(err instanceof AnnictTokenDecryptError)) throw err;
      throw new NonRetryableError(err.message);
    }
  }

  private async createContinuation(
    repo: ReturnType<typeof episodeImportJobRepository>,
    jobId: string,
    userId: string,
    opts: {
      fromInstanceId: string;
      resumeWorkIndex?: number;
      handoffs: number;
    },
  ): Promise<void> {
    const binding = this.env.DANIME_EPISODE_IMPORT;
    if (!binding) {
      throw new NonRetryableError(
        "DANIME_EPISODE_IMPORT binding is required for continuation",
      );
    }
    const limit = this.handoffLimit();
    if (opts.handoffs >= limit) {
      throw new NonRetryableError(
        `episode import job exceeded the workflow handoff limit (${limit})`,
      );
    }
    // インスタンス ID は引き継ぎ回数から決定的に決める（呼び出し元の
    // ID は使い回せない）。自動採番だとステップのリトライで同一ジョブの
    // インスタンスが複数立ち上がり得るが、固定 ID なら 2 回目の create が
    // 失敗するだけで重複起動しない。
    const nextId = `${jobId}-h${opts.handoffs + 1}`;
    await repo.compareAndSetJobInstanceId(jobId, {
      expected: opts.fromInstanceId,
      next: nextId,
    });
    try {
      await binding.create({
        id: nextId,
        params: {
          jobId,
          userId,
          handoffCount: opts.handoffs + 1,
          ...(opts.resumeWorkIndex === undefined
            ? {}
            : { resumeWorkIndex: opts.resumeWorkIndex }),
        },
      });
    } catch (err) {
      // create 成功後にステップが落ちてリトライされた場合、2 回目の
      // create は ID 重複で失敗する。インスタンスが存在していれば
      // 引き継ぎ自体は済んでいるため成功扱いにする。
      const exists = await binding.get(nextId).then(
        () => true,
        () => false,
      );
      if (!exists) throw err;
    }
  }

  private stepBudget(): number {
    const raw = this.env.DANIME_WORKFLOW_STEP_BUDGET;
    const v = Number(raw);
    return Number.isFinite(v) && v >= 1 ? v : STEP_BUDGET_DEFAULT;
  }

  private handoffLimit(): number {
    const raw = this.env.DANIME_MAX_HANDOFFS;
    const v = Number(raw);
    return Number.isFinite(v) && v >= 1 ? v : HANDOFF_LIMIT_DEFAULT;
  }

  private subrequestBudget(): number {
    const raw = this.env.DANIME_SUBREQUEST_BUDGET;
    const v = Number(raw);
    return Number.isFinite(v) && v >= 1 ? v : SUBREQUEST_BUDGET_DEFAULT;
  }

  private d1SubrequestBudget(): number {
    const raw = this.env.DANIME_D1_SUBREQUEST_BUDGET;
    const v = Number(raw);
    return Number.isFinite(v) && v >= 1 ? v : D1_SUBREQUEST_BUDGET_DEFAULT;
  }

  private writeIntervalMs(): number {
    return this.msOverride("DANIME_WRITE_INTERVAL_MS", WRITE_INTERVAL_MS);
  }

  private rateLimitWaitMs(): number {
    return this.msOverride("DANIME_RATE_LIMIT_WAIT_MS", RATE_LIMIT_WAIT_MS);
  }

  private transientRetryWaitMs(): number {
    return this.msOverride(
      "DANIME_TRANSIENT_RETRY_WAIT_MS",
      TRANSIENT_RETRY_WAIT_MS,
    );
  }

  private msOverride(
    name:
      | "DANIME_WRITE_INTERVAL_MS"
      | "DANIME_RATE_LIMIT_WAIT_MS"
      | "DANIME_TRANSIENT_RETRY_WAIT_MS",
    fallback: number,
  ): number {
    const raw = this.env[name];
    if (raw === undefined) return fallback;
    const v = Number(raw);
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  }

  private async fetchBatchEpisodes(
    db: DrizzleDb,
    userId: string,
    refs: DanimeEpisodeJobWorkRef[],
    fetchImpl: typeof fetch,
  ): Promise<{
    entries: [number, AnnictWorkEpisodesBatch][];
    budgetExhausted: boolean;
  }> {
    try {
      const token = await this.resolveToken(db, userId);
      const batch = await fetchAnnictWorksEpisodesBatch(
        token,
        refs.map((r) => r.annictWorkId),
        fetchImpl,
      );
      return {
        entries: batch.map((b) => [b.annictWorkId, b]),
        budgetExhausted: false,
      };
    } catch (err) {
      if (isSubrequestCapError(err)) {
        return { entries: [], budgetExhausted: true };
      }
      throw err;
    }
  }

  private async matchWork(
    db: DrizzleDb,
    repo: ReturnType<typeof episodeImportJobRepository>,
    jobId: string,
    userId: string,
    ref: DanimeEpisodeJobWorkRef,
    episodesByWork: Map<number, AnnictWorkEpisodesBatch>,
    fetchImpl: typeof fetch,
  ): Promise<{ unmatched: number; budgetExhausted: boolean }> {
    try {
      const work = await repo.getJobWork(ref.id);
      if (!work) return { unmatched: 0, budgetExhausted: false };
      const watched = parseJobWorkEpisodes(work.episodesJson).filter(
        (e) => e.watched,
      );
      if (watched.length === 0) {
        return { unmatched: 0, budgetExhausted: false };
      }

      let annictEps: AnnictWorkEpisode[];
      const hit = episodesByWork.get(work.annictWorkId);
      if (hit && !hit.hasMoreEpisodes) {
        annictEps = hit.episodes;
      } else {
        const token = await this.resolveToken(db, userId);
        annictEps =
          (await fetchAnnictWorkEpisodes(
            token,
            work.annictWorkId,
            fetchImpl,
          )) ?? [];
      }

      const res = matchDanimeWorkEpisodes(
        watched.map(({ partId, label, subtitle }) => ({
          partId,
          label,
          subtitle,
        })),
        annictEps,
      );
      const tracked = new Map(
        annictEps.map((e) => [e.annictEpisodeId, e.viewerDidTrack]),
      );
      const existing = await repo.listItemEpisodeIdsIn(
        jobId,
        res.matched.map((m) => m.annictEpisodeId),
      );
      const items = res.matched
        .filter((m) => !existing.has(m.annictEpisodeId))
        .map((m) => {
          const status: "pending" | "skipped" = tracked.get(m.annictEpisodeId)
            ? "skipped"
            : "pending";
          return {
            jobId,
            annictWorkId: work.annictWorkId,
            annictEpisodeId: m.annictEpisodeId,
            episodeNodeId: m.episodeNodeId,
            status,
          };
        });
      await repo.insertJobItems(items);
      return { unmatched: res.unresolved.length, budgetExhausted: false };
    } catch (err) {
      if (isSubrequestCapError(err)) {
        return { unmatched: 0, budgetExhausted: true };
      }
      throw err;
    }
  }

  private async writeChunk(
    db: DrizzleDb,
    repo: ReturnType<typeof episodeImportJobRepository>,
    jobId: string,
    userId: string,
    fetchImpl: typeof fetch,
    shouldHandOff: (processedInChunk: number) => boolean,
  ): Promise<{ processed: number; budgetExhausted: boolean }> {
    let processed = 0;
    try {
      const items = await repo.listPendingItems(jobId, WRITE_CHUNK);
      if (items.length === 0) return { processed: 0, budgetExhausted: false };

      const token = await this.resolveToken(db, userId);
      const worksRepo = worksRepository(db);
      const recordsRepo = episodeRecordsRepository(db, userId);
      const ensured = new Set<number>();
      const trackedNow = new Map<number, Set<number>>();

      for (const item of items) {
        if (shouldHandOff(processed)) {
          return { processed, budgetExhausted: true };
        }
        if (!trackedNow.has(item.annictWorkId)) {
          try {
            const eps = await fetchAnnictWorkEpisodes(
              token,
              item.annictWorkId,
              fetchImpl,
            );
            trackedNow.set(
              item.annictWorkId,
              new Set(
                (eps ?? [])
                  .filter((e) => e.viewerDidTrack)
                  .map((e) => e.annictEpisodeId),
              ),
            );
          } catch (err) {
            if (isSubrequestCapError(err)) throw err;
            trackedNow.set(item.annictWorkId, new Set());
          }
        }
        if (trackedNow.get(item.annictWorkId)?.has(item.annictEpisodeId)) {
          await repo.finishItem(jobId, item.id, "skipped");
          processed += 1;
          continue;
        }
        await sleep(this.writeIntervalMs());
        if (!ensured.has(item.annictWorkId)) {
          const row = await fetchMissingAnnictWorkRow(
            worksRepo,
            token,
            item.annictWorkId,
            fetchImpl,
          );
          if (row) await worksRepo.upsertAnnictWork(row);
          ensured.add(item.annictWorkId);
        }
        const result = await this.writeOne(
          token,
          item.episodeNodeId,
          fetchImpl,
        );
        await settleItemThenMirrorRecord(
          repo,
          recordsRepo,
          jobId,
          item,
          result,
        );
        processed += 1;
      }
      return { processed, budgetExhausted: false };
    } catch (err) {
      if (isSubrequestCapError(err)) {
        return { processed, budgetExhausted: true };
      }
      throw err;
    }
  }

  private async writeOne(
    token: string,
    episodeNodeId: string,
    fetchImpl: typeof fetch,
  ): Promise<WriteResult> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const record = await createAnnictRecord(
          token,
          episodeNodeId,
          fetchImpl,
        );
        return { status: "done", record };
      } catch (err) {
        if (isSubrequestCapError(err)) throw err;
        if (
          err instanceof AnnictApiError &&
          err.status === 429 &&
          attempt === 0
        ) {
          await sleep(this.rateLimitWaitMs());
          continue;
        }
        if (isRetriableAnnictError(err) && attempt === 0) {
          await sleep(this.transientRetryWaitMs());
          continue;
        }
        return { status: "failed", error: errorMessage(err) };
      }
    }
    return { status: "failed", error: "unreachable" };
  }
}
