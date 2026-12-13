import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { introspectWorkflowInstance } from "cloudflare:test";
import { eq, DrizzleQueryError } from "drizzle-orm";
import { setupTestDb } from "../../test-utils/setup-db";
import {
  annictTokens,
  annictWorks,
  danimeEpisodeImportItems,
  danimeEpisodeImportJobs,
  danimeEpisodeImportWorks,
  episodeRecords,
  users,
} from "@api/db/schema";
import { encryptToken } from "@api/lib/annict/crypto";
import type { DanimeEpisodeJobStatus } from "@api/db/schema";
import { isSubrequestLimitError } from "./episodeImportWorkflow";

const USER_ID = "user_epwf01";
const ANNICT_WORK_ID = 555;
const PLAIN_TOKEN = "annict_test_token";
// テスト用の暗号鍵。実行ごとに生成し env に差し込む（固定値の埋め込みは
// シークレットスキャンの誤検知を招く）。.dev.vars の実鍵とは別物にして、
// env 上の値が Workflow 側に届くこと自体を検証する。
const TEST_ENC_KEY = btoa(
  String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))),
);

type Db = Awaited<ReturnType<typeof setupTestDb>>;

async function seedUserAndToken(db: Db) {
  const now = new Date();
  await db.insert(users).values({
    id: USER_ID,
    username: "epwf",
    createdAt: now,
    updatedAt: now,
  });
  const encrypted = await encryptToken(PLAIN_TOKEN, TEST_ENC_KEY);
  await db.insert(annictTokens).values({
    userId: USER_ID,
    encryptedToken: encrypted,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(annictWorks).values({
    annictWorkId: ANNICT_WORK_ID,
    title: "テスト作品",
    updatedAt: now,
  });
}

async function seedUserOnly(db: Db) {
  const now = new Date();
  await db.insert(users).values({
    id: USER_ID,
    username: "epwf",
    createdAt: now,
    updatedAt: now,
  });
}

async function seedJob(
  db: Db,
  opts: { status?: DanimeEpisodeJobStatus; jobId?: string } = {},
) {
  const now = new Date();
  const jobId = opts.jobId ?? crypto.randomUUID();
  await db.insert(danimeEpisodeImportJobs).values({
    id: jobId,
    userId: USER_ID,
    status: opts.status ?? "matching",
    workflowInstanceId: jobId,
    createdAt: now,
    updatedAt: now,
  });
  return jobId;
}

async function seedWork(
  db: Db,
  jobId: string,
  episodesJson: string,
  annictWorkId = ANNICT_WORK_ID,
) {
  await db.insert(danimeEpisodeImportWorks).values({
    jobId,
    danimeWorkId: "dwork-1",
    annictWorkId,
    episodesJson,
  });
}

async function getJob(db: Db, jobId: string) {
  return db.query.danimeEpisodeImportJobs.findFirst({
    where: eq(danimeEpisodeImportJobs.id, jobId),
  });
}

async function waitForJob(
  db: Db,
  jobId: string,
  statuses: string[],
  timeoutMs = 25_000,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const job = await getJob(db, jobId);
    if (job && statuses.includes(job.status)) return job;
    await new Promise((r) => setTimeout(r, 200));
  }
  const job = await getJob(db, jobId);
  throw new Error(
    `job did not reach ${statuses.join("/")} (status=${job?.status}, error=${job?.error})`,
  );
}

type AnnictMockCall = {
  query: string;
  episodeId: string | undefined;
  after: string | null | undefined;
};

function installAnnictMock(opts?: {
  createRecord?: (call: AnnictMockCall, index: number) => Response;
  batchEpisodes?: (call: AnnictMockCall) => Response;
  workEpisodes?: (call: AnnictMockCall) => Response;
  trackedEpisodes?: number[];
}) {
  const tracked = new Set(opts?.trackedEpisodes ?? [102]);
  const defaultEpisodes = () =>
    jsonResponse({
      data: {
        searchWorks: {
          nodes: [
            {
              annictId: ANNICT_WORK_ID,
              episodes: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    id: "Ep-101",
                    annictId: 101,
                    number: 1,
                    numberText: "第1話",
                    sortNumber: 1,
                    title: "サブタイトル1",
                    viewerDidTrack: tracked.has(101),
                    viewerRecordsCount: tracked.has(101) ? 1 : 0,
                  },
                  {
                    id: "Ep-102",
                    annictId: 102,
                    number: 2,
                    numberText: "第2話",
                    sortNumber: 2,
                    title: "サブタイトル2",
                    viewerDidTrack: tracked.has(102),
                    viewerRecordsCount: tracked.has(102) ? 1 : 0,
                  },
                ],
              },
            },
          ],
        },
      },
    });
  const calls: AnnictMockCall[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    const body =
      typeof init?.body === "string"
        ? (JSON.parse(init.body) as {
            query?: string;
            variables?: { episodeId?: string; after?: string | null };
          })
        : {};
    const q = body.query ?? "";
    const call = {
      query: q,
      episodeId: body.variables?.episodeId,
      after: body.variables?.after,
    };
    calls.push(call);
    if (q.includes("createRecord")) {
      return (
        opts?.createRecord?.(call, calls.length - 1) ??
        jsonResponse({
          data: {
            createRecord: {
              record: {
                id: "Rec-1",
                annictId: 9001,
                createdAt: "2026-01-01T00:00:00Z",
              },
            },
          },
        })
      );
    }
    if (q.includes("query WorksEpisodes")) {
      return opts?.batchEpisodes?.(call) ?? defaultEpisodes();
    }
    if (q.includes("query WorkEpisodes")) {
      return opts?.workEpisodes?.(call) ?? defaultEpisodes();
    }
    return jsonResponse({
      data: {
        searchWorks: {
          nodes: [
            {
              annictId: ANNICT_WORK_ID,
              id: "Work-555",
              title: "テスト作品",
              titleKana: null,
              titleEn: null,
              seasonName: null,
              seasonYear: null,
              watchersCount: null,
              malAnimeId: null,
              image: {
                internalUrl: null,
                recommendedImageUrl: null,
                facebookOgImageUrl: null,
                twitterBiggerAvatarUrl: null,
                twitterAvatarUrl: null,
                twitterNormalAvatarUrl: null,
                twitterMiniAvatarUrl: null,
              },
            },
          ],
        },
      },
    });
  });
  return calls;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const WORK_EPISODES_JSON = JSON.stringify([
  { partId: "0001", watched: true, label: "第1話", subtitle: "サブタイトル1" },
  { partId: "0002", watched: true, label: "第2話", subtitle: "サブタイトル2" },
  { partId: "0003", watched: true, label: "本編", subtitle: "" },
]);

describe("dアニメ話記録 Workflow（issue #477）", () => {
  let db: Db;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    // Workflow は this.env を共有するため、env オブジェクトへの代入は
    // Workflow 側にも届く。待ち時間・ステップ上限を潰して、実時間を
    // 待たずジョブを最後まで走らせ、小さいジョブでも引き継ぎを通す。
    env.ANNICT_ENCRYPTION_KEY = TEST_ENC_KEY;
    env.DANIME_WRITE_INTERVAL_MS = "0";
    env.DANIME_RATE_LIMIT_WAIT_MS = "1";
    env.DANIME_TRANSIENT_RETRY_WAIT_MS = "1";
    env.DANIME_WORKFLOW_STEP_BUDGET = "5";
    env.DANIME_SUBREQUEST_BUDGET = "40";
    env.DANIME_D1_SUBREQUEST_BUDGET = "500";
    env.DANIME_MAX_HANDOFFS = "100";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("対応付け → 書き込み → 完了まで走り、記録済みの話はスキップされる", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db);
    await seedWork(db, jobId, WORK_EPISODES_JSON);
    const calls = installAnnictMock();

    const inst = await introspectWorkflowInstance(
      env.DANIME_EPISODE_IMPORT,
      jobId,
    );
    await inst.modify(async (m) => {
      await m.disableRetryDelays();
    });
    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    expect({
      total: job.total,
      done: job.done,
      failed: job.failed,
      skipped: job.skipped,
      unmatched: job.unmatched,
    }).toEqual({ total: 1, done: 1, failed: 0, skipped: 1, unmatched: 1 });

    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items).toHaveLength(2);
    const byEpisode = new Map(items.map((i) => [i.annictEpisodeId, i]));
    expect(byEpisode.get(101)?.status).toBe("done");
    expect(byEpisode.get(102)?.status).toBe("skipped");

    const recordCalls = calls.filter((c) => c.query.includes("createRecord"));
    expect(recordCalls).toHaveLength(1);
    expect(recordCalls[0]!.episodeId).toBe("Ep-101");

    const logs = await db
      .select()
      .from(episodeRecords)
      .where(eq(episodeRecords.annictEpisodeId, 101));
    expect(logs).toHaveLength(1);
    expect(logs[0]!.userId).toBe(USER_ID);
    await inst.dispose();
  });

  it("writing の途中から始まるジョブは pending だけを書き、done 済みを再送しない", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db, { status: "writing" });
    const now = new Date();
    await db.insert(danimeEpisodeImportItems).values([
      {
        jobId,
        annictWorkId: ANNICT_WORK_ID,
        annictEpisodeId: 101,
        episodeNodeId: "Ep-101",
        status: "done",
        updatedAt: now,
      },
      {
        jobId,
        annictWorkId: ANNICT_WORK_ID,
        annictEpisodeId: 102,
        episodeNodeId: "Ep-102",
        status: "pending",
        updatedAt: now,
      },
    ]);
    const calls = installAnnictMock({ trackedEpisodes: [] });

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");

    expect(calls.filter((c) => c.query.includes("episodes"))).toHaveLength(1);
    const recordCalls = calls.filter((c) => c.query.includes("createRecord"));
    expect(recordCalls).toHaveLength(1);
    expect(recordCalls[0]!.episodeId).toBe("Ep-102");
  });

  it("書き込み直前の再確認で記録済みが見つかった話は送らずスキップする", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db, { status: "writing" });
    const now = new Date();
    await db.insert(danimeEpisodeImportItems).values([
      {
        jobId,
        annictWorkId: ANNICT_WORK_ID,
        annictEpisodeId: 102,
        episodeNodeId: "Ep-102",
        status: "pending",
        updatedAt: now,
      },
    ]);
    const calls = installAnnictMock();

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");

    expect(calls.filter((c) => c.query.includes("createRecord"))).toHaveLength(
      0,
    );
    const item = await db.query.danimeEpisodeImportItems.findFirst();
    expect(item?.status).toBe("skipped");
  });

  it("対応付けステップが 1 回落ちてもリトライで最後まで走る", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db);
    await seedWork(db, jobId, WORK_EPISODES_JSON);
    installAnnictMock();

    const inst = await introspectWorkflowInstance(
      env.DANIME_EPISODE_IMPORT,
      jobId,
    );
    await inst.modify(async (m) => {
      await m.disableRetryDelays();
      await m.mockStepError({ name: "match-0" }, new Error("injected"), 1);
    });
    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    await inst.dispose();
  });

  it("完了済みジョブの再実行は何も書かない（二重起動の保険）", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db, { status: "completed" });
    const calls = installAnnictMock();

    await env.DANIME_EPISODE_IMPORT.create({
      id: `${jobId}-again`,
      params: { jobId, userId: USER_ID },
    });
    await new Promise((r) => setTimeout(r, 1_500));
    expect(calls).toHaveLength(0);
    const job = await getJob(db, jobId);
    expect(job?.status).toBe("completed");
  });

  it("Annict トークンが無いジョブは failed になる", async () => {
    await seedUserOnly(db);
    const jobId = await seedJob(db);
    await seedWork(db, jobId, WORK_EPISODES_JSON);
    installAnnictMock();

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["failed"]);
    expect(job.status).toBe("failed");
  });

  it("createRecord の 429 は待って再試行して done になる", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db, { status: "writing" });
    const now = new Date();
    await db.insert(danimeEpisodeImportItems).values({
      jobId,
      annictWorkId: ANNICT_WORK_ID,
      annictEpisodeId: 101,
      episodeNodeId: "Ep-101",
      status: "pending",
      updatedAt: now,
    });
    let recordAttempts = 0;
    const calls = installAnnictMock({
      createRecord: () => {
        recordAttempts += 1;
        if (recordAttempts === 1) {
          return jsonResponse({ errors: [{ message: "rate limited" }] }, 429);
        }
        return jsonResponse({
          data: {
            createRecord: {
              record: {
                id: "Rec-1",
                annictId: 9001,
                createdAt: "2026-01-01T00:00:00Z",
              },
            },
          },
        });
      },
    });

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items[0]!.status).toBe("done");
    expect(
      calls.filter((c) => c.query.includes("createRecord")).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("サブリクエスト予算を使い切った話は failed にせず pending のまま残し、後続インスタンスが書き込む", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db, { status: "writing" });
    const now = new Date();
    await db.insert(danimeEpisodeImportItems).values(
      [101, 102, 103, 104, 105].map((annictEpisodeId) => ({
        jobId,
        annictWorkId: ANNICT_WORK_ID,
        annictEpisodeId,
        episodeNodeId: `Ep-${annictEpisodeId}`,
        status: "pending" as const,
        updatedAt: now,
      })),
    );
    env.DANIME_SUBREQUEST_BUDGET = "4";
    const calls = installAnnictMock({ trackedEpisodes: [] });

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items.map((i) => i.status).toSorted()).toEqual([
      "done",
      "done",
      "done",
      "done",
      "done",
    ]);
    expect(calls.filter((c) => c.query.includes("createRecord"))).toHaveLength(
      5,
    );
  });

  it("Workers のサブリクエスト上限で fetch が例外になった話も pending のまま後続インスタンスで書き込まれる", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db, { status: "writing" });
    const now = new Date();
    await db.insert(danimeEpisodeImportItems).values([
      {
        jobId,
        annictWorkId: ANNICT_WORK_ID,
        annictEpisodeId: 101,
        episodeNodeId: "Ep-101",
        status: "pending",
        updatedAt: now,
      },
      {
        jobId,
        annictWorkId: ANNICT_WORK_ID,
        annictEpisodeId: 102,
        episodeNodeId: "Ep-102",
        status: "pending",
        updatedAt: now,
      },
    ]);
    let ep102Attempts = 0;
    const calls = installAnnictMock({
      trackedEpisodes: [],
      createRecord: (call) => {
        if (call.episodeId === "Ep-102" && ep102Attempts++ === 0) {
          throw new Error("Too many subrequests.");
        }
        return jsonResponse({
          data: {
            createRecord: {
              record: {
                id: "Rec-1",
                annictId: 9001,
                createdAt: "2026-01-01T00:00:00Z",
              },
            },
          },
        });
      },
    });

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items.map((i) => i.status).toSorted()).toEqual(["done", "done"]);
    const ep102Calls = calls.filter((c) => c.episodeId === "Ep-102");
    expect(ep102Calls).toHaveLength(2);
  });

  it("対応付けの途中で予算を使い切ったジョブは、中断した作品から引き継いで完了する", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db);
    await seedWork(db, jobId, WORK_EPISODES_JSON);
    await seedWork(db, jobId, WORK_EPISODES_JSON);
    env.DANIME_SUBREQUEST_BUDGET = "3";
    const pagedEpisodes = (call: AnnictMockCall) =>
      jsonResponse({
        data: {
          searchWorks: {
            nodes: [
              {
                annictId: ANNICT_WORK_ID,
                episodes: {
                  pageInfo:
                    call.after == null
                      ? { hasNextPage: true, endCursor: "page-2" }
                      : { hasNextPage: false, endCursor: null },
                  nodes:
                    call.after == null
                      ? [
                          {
                            id: "Ep-101",
                            annictId: 101,
                            number: 1,
                            numberText: "第1話",
                            sortNumber: 1,
                            title: "サブタイトル1",
                            viewerDidTrack: false,
                            viewerRecordsCount: 0,
                          },
                        ]
                      : [
                          {
                            id: "Ep-102",
                            annictId: 102,
                            number: 2,
                            numberText: "第2話",
                            sortNumber: 2,
                            title: "サブタイトル2",
                            viewerDidTrack: false,
                            viewerRecordsCount: 0,
                          },
                        ],
                },
              },
            ],
          },
        },
      });
    const calls = installAnnictMock({
      trackedEpisodes: [],
      batchEpisodes: () =>
        jsonResponse({
          data: {
            searchWorks: {
              nodes: [
                {
                  annictId: ANNICT_WORK_ID,
                  episodes: {
                    pageInfo: { hasNextPage: true, endCursor: null },
                    nodes: [],
                  },
                },
              ],
            },
          },
        }),
      workEpisodes: pagedEpisodes,
    });

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.status === "done")).toBe(true);
    expect(calls.filter((c) => c.query.includes("createRecord"))).toHaveLength(
      2,
    );
  });

  it("前のジョブで failed になった話は、新しいジョブで再び書き込み対象になる", async () => {
    await seedUserAndToken(db);
    const oldJobId = await seedJob(db, { status: "completed" });
    const now = new Date();
    await db.insert(danimeEpisodeImportItems).values({
      jobId: oldJobId,
      annictWorkId: ANNICT_WORK_ID,
      annictEpisodeId: 101,
      episodeNodeId: "Ep-101",
      status: "failed",
      error: "Annict GraphQL request failed",
      updatedAt: now,
    });

    const jobId = await seedJob(db);
    await seedWork(db, jobId, WORK_EPISODES_JSON);
    const calls = installAnnictMock();

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    const recordCalls = calls.filter((c) => c.query.includes("createRecord"));
    expect(recordCalls).toHaveLength(1);
    expect(recordCalls[0]!.episodeId).toBe("Ep-101");
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items.find((i) => i.annictEpisodeId === 101)?.status).toBe("done");
  });

  it("予算が 1 話ぶん未満でも 1 話ずつ進み、無限引き継ぎにならず完了する", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db, { status: "writing" });
    const now = new Date();
    await db.insert(danimeEpisodeImportItems).values(
      [101, 102, 103].map((annictEpisodeId) => ({
        jobId,
        annictWorkId: ANNICT_WORK_ID,
        annictEpisodeId,
        episodeNodeId: `Ep-${annictEpisodeId}`,
        status: "pending" as const,
        updatedAt: now,
      })),
    );
    env.DANIME_SUBREQUEST_BUDGET = "1";
    const calls = installAnnictMock({ trackedEpisodes: [] });

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items.every((i) => i.status === "done")).toBe(true);
    expect(calls.filter((c) => c.query.includes("createRecord"))).toHaveLength(
      3,
    );
  });

  it("予算が話一覧 1 作品ぶん未満でも、ページング途中で中断せず作品ごとに進んで完了する", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db);
    await seedWork(db, jobId, WORK_EPISODES_JSON);
    await seedWork(db, jobId, WORK_EPISODES_JSON);
    env.DANIME_SUBREQUEST_BUDGET = "2";
    const pagedEpisodes = (call: AnnictMockCall) =>
      jsonResponse({
        data: {
          searchWorks: {
            nodes: [
              {
                annictId: ANNICT_WORK_ID,
                episodes: {
                  pageInfo:
                    call.after == null
                      ? { hasNextPage: true, endCursor: "page-2" }
                      : { hasNextPage: false, endCursor: null },
                  nodes:
                    call.after == null
                      ? [
                          {
                            id: "Ep-101",
                            annictId: 101,
                            number: 1,
                            numberText: "第1話",
                            sortNumber: 1,
                            title: "サブタイトル1",
                            viewerDidTrack: false,
                            viewerRecordsCount: 0,
                          },
                        ]
                      : [
                          {
                            id: "Ep-102",
                            annictId: 102,
                            number: 2,
                            numberText: "第2話",
                            sortNumber: 2,
                            title: "サブタイトル2",
                            viewerDidTrack: false,
                            viewerRecordsCount: 0,
                          },
                        ],
                },
              },
            ],
          },
        },
      });
    const calls = installAnnictMock({
      trackedEpisodes: [],
      batchEpisodes: () =>
        jsonResponse({
          data: {
            searchWorks: {
              nodes: [
                {
                  annictId: ANNICT_WORK_ID,
                  episodes: {
                    pageInfo: { hasNextPage: true, endCursor: null },
                    nodes: [],
                  },
                },
              ],
            },
          },
        }),
      workEpisodes: pagedEpisodes,
    });

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.status === "done")).toBe(true);
    expect(calls.filter((c) => c.query.includes("createRecord"))).toHaveLength(
      2,
    );
  });

  it("D1 呼び出しが多いジョブは D1 予算の上限前に引き継ぎ、記録インスタンスが引き継ぎ先になる", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db);
    for (let i = 0; i < 6; i++) {
      await seedWork(db, jobId, WORK_EPISODES_JSON);
    }
    env.DANIME_WORKFLOW_STEP_BUDGET = "100";
    env.DANIME_D1_SUBREQUEST_BUDGET = "12";
    const calls = installAnnictMock();

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["completed", "failed"]);
    expect(job.status).toBe("completed");
    expect(job.workflowInstanceId).toMatch(new RegExp(`^${jobId}-h\\d+$`));
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items).toHaveLength(2);
    expect(items.find((i) => i.annictEpisodeId === 101)?.status).toBe("done");
    expect(items.find((i) => i.annictEpisodeId === 102)?.status).toBe(
      "skipped",
    );
    expect(calls.filter((c) => c.query.includes("createRecord"))).toHaveLength(
      1,
    );
  });

  it("引き継ぎ回数の上限を超えたジョブは failed になる", async () => {
    await seedUserAndToken(db);
    const jobId = await seedJob(db, { status: "writing" });
    const now = new Date();
    await db.insert(danimeEpisodeImportItems).values(
      [101, 102, 103].map((annictEpisodeId) => ({
        jobId,
        annictWorkId: ANNICT_WORK_ID,
        annictEpisodeId,
        episodeNodeId: `Ep-${annictEpisodeId}`,
        status: "pending" as const,
        updatedAt: now,
      })),
    );
    env.DANIME_SUBREQUEST_BUDGET = "1";
    env.DANIME_MAX_HANDOFFS = "1";
    installAnnictMock({ trackedEpisodes: [] });

    await env.DANIME_EPISODE_IMPORT.create({
      id: jobId,
      params: { jobId, userId: USER_ID },
    });

    const job = await waitForJob(db, jobId, ["failed"]);
    expect(job.status).toBe("failed");
    expect(job.error).toContain("handoff limit");
    const items = await db
      .select()
      .from(danimeEpisodeImportItems)
      .where(eq(danimeEpisodeImportItems.jobId, jobId));
    expect(items.filter((i) => i.status === "done")).toHaveLength(2);
    expect(items.filter((i) => i.status === "pending")).toHaveLength(1);
  });

  it("D1 の上限エラーが DrizzleQueryError に包まれていても cause を見て上限到達と判定する", () => {
    const wrapped = new DrizzleQueryError(
      "SELECT 1",
      [],
      new Error("Too many subrequests."),
    );
    expect(isSubrequestLimitError(wrapped)).toBe(true);
    const other = new DrizzleQueryError(
      "SELECT 1",
      [],
      new Error("no such table: foo"),
    );
    expect(isSubrequestLimitError(other)).toBe(false);
    expect(isSubrequestLimitError(new Error("some other failure"))).toBe(false);
  });
});
