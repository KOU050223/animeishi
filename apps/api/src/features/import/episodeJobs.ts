import { createDb } from "@/db/client";
import { requireAuth } from "@/middleware/auth";
import type { AuthVariables } from "@/middleware/auth";
import { annictRepository } from "../annict/repository";
import type { DanimeEpisodeImportJob } from "@/db/schema";
import {
  createDanimeEpisodeJobRoute,
  getCurrentDanimeEpisodeJobRoute,
} from "./schema";
import { createOpenApiApp } from "@/lib/openapi";
import { episodeImportJobRepository, RUNNING_JOB_STATUSES } from "./repository";
import type { DanimeEpisodeImportParams } from "./episodeImportWorkflow";

type EpisodeJobBindings = {
  DB: D1Database;
  DANIME_EPISODE_IMPORT?: Workflow<DanimeEpisodeImportParams>;
};

const MISSING_INSTANCE_GRACE_MS = 60_000;
const UNTRACKED_STALLED_GRACE_MS = 15 * 60_000;

function toJobDto(job: DanimeEpisodeImportJob) {
  return {
    id: job.id,
    status: job.status,
    total: job.total,
    done: job.done,
    failed: job.failed,
    skipped: job.skipped,
    unmatched: job.unmatched,
    error: job.error,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

async function reconcileJobWithWorkflow(
  repo: ReturnType<typeof episodeImportJobRepository>,
  binding: Workflow<DanimeEpisodeImportParams>,
  job: DanimeEpisodeImportJob,
): Promise<"running" | "settled"> {
  const instanceId = job.workflowInstanceId ?? job.id;
  const tracked = job.workflowInstanceId != null;
  const settle = async (
    status: "completed" | "failed",
    error?: string,
  ): Promise<"running" | "settled"> =>
    (await repo.settleJobStatus(job.id, status, error, instanceId))
      ? "settled"
      : "running";
  const untrackedActivityIsStale = async (): Promise<boolean> => {
    const itemAt = await repo.latestItemActivityAt(job.id);
    const lastActivityMs = Math.max(
      job.updatedAt.getTime(),
      itemAt?.getTime() ?? 0,
    );
    return Date.now() - lastActivityMs > UNTRACKED_STALLED_GRACE_MS;
  };
  const failIfMissing = async (): Promise<"running" | "settled"> => {
    if (tracked) {
      const ageMs = Date.now() - job.updatedAt.getTime();
      if (ageMs < MISSING_INSTANCE_GRACE_MS) return "running";
    } else if (!(await untrackedActivityIsStale())) {
      return "running";
    }
    return settle("failed", `workflow instance was lost: ${instanceId}`);
  };

  let st: InstanceStatus;
  try {
    st = await (await binding.get(instanceId)).status();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/not.?found/i.test(message)) return failIfMissing();
    return "running";
  }

  if (st.status === "unknown") return failIfMissing();
  if (st.status === "errored" || st.status === "terminated") {
    if (!tracked && !(await untrackedActivityIsStale())) return "running";
    return settle("failed", st.error?.message ?? `workflow ${st.status}`);
  }
  if (st.status === "complete") {
    const [pending] = await repo.listPendingItems(job.id, 1);
    if (job.status === "writing" && !pending) {
      return settle("completed");
    }
    if (tracked) {
      return settle(
        "failed",
        `workflow instance completed while the job is still ${job.status}`,
      );
    }
    if (await untrackedActivityIsStale()) {
      return settle(
        "failed",
        `untracked workflow successor appears stalled (instance ${instanceId} completed)`,
      );
    }
  }
  return "running";
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
export const danimeEpisodeJobs = app
  .openapi(createDanimeEpisodeJobRoute, async (c) => {
    const userId = c.get("clerkUserId");
    const { works } = c.req.valid("json");
    const { DB, DANIME_EPISODE_IMPORT } = c.env as EpisodeJobBindings;
    const db = createDb(DB);
    const repo = episodeImportJobRepository(db);

    const running = await repo.getRunningJobForUser(userId);
    if (running) {
      const settled = DANIME_EPISODE_IMPORT
        ? (await reconcileJobWithWorkflow(
            repo,
            DANIME_EPISODE_IMPORT,
            running,
          )) === "settled"
        : false;
      if (!settled) {
        return c.json({ job: toJobDto(running), created: false }, 200);
      }
    }

    const tokenRow = await annictRepository(db, userId).getAnnictTokenRow();
    if (!tokenRow) {
      return c.json(
        {
          error: "Web Annict linking is required for episode import",
          code: "annict_token_required",
        },
        401,
      );
    }
    if (!DANIME_EPISODE_IMPORT) {
      return c.json(
        {
          error: "Episode import is unavailable",
          code: "episode_import_unavailable",
        },
        503,
      );
    }

    const jobId = crypto.randomUUID();
    try {
      await repo.createJob(jobId, userId);
    } catch (err) {
      const concurrent = await repo.getRunningJobForUser(userId);
      if (concurrent) {
        return c.json({ job: toJobDto(concurrent), created: false }, 200);
      }
      throw err;
    }
    try {
      await repo.insertJobWorks(
        works.map((w) => ({
          jobId,
          danimeWorkId: w.danimeWorkId,
          annictWorkId: w.annictWorkId,
          episodesJson: JSON.stringify(w.episodes),
        })),
      );
      await DANIME_EPISODE_IMPORT.create({
        id: jobId,
        params: { jobId, userId },
      });
    } catch (err) {
      await repo.setJobStatus(
        jobId,
        "failed",
        err instanceof Error ? err.message : String(err),
      );
      throw err;
    }
    const job = await repo.getJob(jobId);
    return c.json({ job: job ? toJobDto(job) : null, created: true }, 201);
  })
  .openapi(getCurrentDanimeEpisodeJobRoute, async (c) => {
    const userId = c.get("clerkUserId");
    const { DB, DANIME_EPISODE_IMPORT } = c.env as EpisodeJobBindings;
    const db = createDb(DB);
    const repo = episodeImportJobRepository(db);
    const job = await repo.getLatestJobForUser(userId);
    if (!job) return c.json({ job: null }, 200);

    if (RUNNING_JOB_STATUSES.includes(job.status) && DANIME_EPISODE_IMPORT) {
      const settled =
        (await reconcileJobWithWorkflow(repo, DANIME_EPISODE_IMPORT, job)) ===
        "settled";
      if (settled) {
        const updated = await repo.getJob(job.id);
        return c.json({ job: updated ? toJobDto(updated) : null }, 200);
      }
    }
    return c.json({ job: toJobDto(job) }, 200);
  });
