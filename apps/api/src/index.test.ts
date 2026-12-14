import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/cloudflare";
import { resetLocalSuppression } from "@api/lib/discordAlert";

const jobs = vi.hoisted(() => ({
  resolveMissingMalIds: vi.fn<(db: unknown) => Promise<number>>(),
  resolvePendingImageFallbacks:
    vi.fn<(...args: unknown[]) => Promise<number>>(),
  resolvePendingWorkGenres: vi.fn<(...args: unknown[]) => Promise<number>>(),
  checkPushReceipts: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  sendFriendActivityDigests: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock("@sentry/cloudflare", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sentry/cloudflare")>();
  return {
    ...actual,
    withSentry: vi.fn((_options: unknown, handler: unknown) => handler),
    captureException: vi.fn(),
  };
});

vi.mock("@api/lib/providers/kitsu/titleSearch", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@api/lib/providers/kitsu/titleSearch")
  >()),
  resolveMissingMalIds: jobs.resolveMissingMalIds,
}));

vi.mock("@api/lib/catalog/imageFallbackPending", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@api/lib/catalog/imageFallbackPending")
  >()),
  resolvePendingImageFallbacks: jobs.resolvePendingImageFallbacks,
}));

vi.mock("@api/lib/catalog/workGenres", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@api/lib/catalog/workGenres")>()),
  resolvePendingWorkGenres: jobs.resolvePendingWorkGenres,
}));

vi.mock("@api/features/notifications/receipts", () => ({
  checkPushReceipts: jobs.checkPushReceipts,
}));

vi.mock("@api/features/notifications/digest", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@api/features/notifications/digest")
  >()),
  sendFriendActivityDigests: jobs.sendFriendActivityDigests,
}));

import handler from "@api/index";

const WEBHOOK = "https://discord.com/api/webhooks/1/secret-token";
const captureException = vi.mocked(Sentry.captureException);

function fakeKv() {
  const store = new Map<string, string>();
  return {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    delete: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  };
}

type ScheduledEnv = Parameters<NonNullable<typeof handler.scheduled>>[1];

function runScheduled(env: object, cron = "*/30 * * * *"): Promise<unknown[]> {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: vi.fn((p: Promise<unknown>) => {
      pending.push(p);
    }),
    passThroughOnException: () => {},
  } as unknown as ExecutionContext;
  handler.scheduled(
    { cron, scheduledTime: Date.now(), noRetry: vi.fn() },
    env as ScheduledEnv,
    ctx,
  );
  return Promise.all(pending);
}

function cronEnv(kv: ReturnType<typeof fakeKv>) {
  return {
    DB: {},
    DISCORD_WEBHOOK_URL: WEBHOOK,
    ALERT_STATE: kv,
    ENVIRONMENT: "production",
  };
}

describe("CORS プリフライト", () => {
  const ctx = {
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as unknown as ExecutionContext;

  function preflight(requestMethod: string) {
    return handler.fetch(
      new Request("https://api.example.test/me/exchange-records/1", {
        method: "OPTIONS",
        headers: {
          Origin: "https://animeishi.uomi.dev",
          "Access-Control-Request-Method": requestMethod,
          "Access-Control-Request-Headers": "authorization,content-type",
        },
      }),
      {
        ALLOWED_ORIGINS: "https://animeishi.uomi.dev",
      },
      ctx,
    );
  }

  it("PATCH を許可する", async () => {
    const res = await preflight("PATCH");

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(
      "https://animeishi.uomi.dev",
    );
    expect(res.headers.get("access-control-allow-methods")).toContain("PATCH");
  });

  it("既存メソッドは引き続き許可する", async () => {
    const res = await preflight("PUT");

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-methods")).toContain("PUT");
  });

  it("セキュリティヘッダを付けても CORS の許可は変わらない", async () => {
    const res = await preflight("GET");

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(
      "https://animeishi.uomi.dev",
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cross-origin-resource-policy")).toBeNull();
  });
});

describe("scheduled cron の失敗通知（issue #233）", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    resetLocalSuppression();
    jobs.resolveMissingMalIds.mockResolvedValue(0);
    jobs.resolvePendingImageFallbacks.mockResolvedValue(0);
    jobs.resolvePendingWorkGenres.mockResolvedValue(0);
    jobs.checkPushReceipts.mockResolvedValue({});
    jobs.sendFriendActivityDigests.mockResolvedValue({});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("20 時 JST の Cron では活動のまとめだけを送り、30 分おきの Cron では receipt を確かめてからカタログを補う", async () => {
    await runScheduled(cronEnv(fakeKv()), "0 11 * * *");
    expect(jobs.sendFriendActivityDigests).toHaveBeenCalledTimes(1);
    expect(jobs.checkPushReceipts).not.toHaveBeenCalled();
    expect(jobs.resolveMissingMalIds).not.toHaveBeenCalled();

    await runScheduled(cronEnv(fakeKv()));
    expect(jobs.sendFriendActivityDigests).toHaveBeenCalledTimes(1);
    expect(jobs.checkPushReceipts).toHaveBeenCalledTimes(1);
    expect(jobs.resolveMissingMalIds).toHaveBeenCalledTimes(1);
  });

  it("全ジョブが成功したら Sentry にも Discord にも送らない", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await runScheduled(cronEnv(fakeKv()));

    expect(jobs.resolveMissingMalIds).toHaveBeenCalledTimes(1);
    expect(jobs.resolvePendingImageFallbacks).toHaveBeenCalledTimes(1);
    expect(jobs.resolvePendingWorkGenres).toHaveBeenCalledTimes(1);
    expect(captureException).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("1 回の失敗は Sentry にだけ送り、もう片方のジョブは実行される", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    jobs.resolveMissingMalIds.mockRejectedValueOnce(new Error("kitsu down"));

    await runScheduled(cronEnv(fakeKv()));

    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0]![0]).toBeInstanceOf(Error);
    expect(jobs.resolvePendingImageFallbacks).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("連続して失敗すると同じジョブだけ Discord に送る", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    const kv = fakeKv();
    const env = cronEnv(kv);
    jobs.resolveMissingMalIds.mockRejectedValue(new Error("kitsu down"));

    await runScheduled(env);
    expect(fetchSpy).not.toHaveBeenCalled();

    await runScheduled(env);

    expect(captureException).toHaveBeenCalledTimes(2);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = fetchSpy.mock.calls[0]![1]?.body as string;
    expect(body).toContain("`cron:mal_id_search` が 2 回連続で失敗");
    expect(body).not.toContain("image_fallback");
  });

  it("途中で成功すると連続カウントがリセットされ、次の失敗は送らない", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    const kv = fakeKv();
    const env = cronEnv(kv);
    jobs.resolveMissingMalIds.mockRejectedValueOnce(new Error("kitsu down"));

    await runScheduled(env);
    await runScheduled(env);
    jobs.resolveMissingMalIds.mockRejectedValueOnce(new Error("kitsu down"));
    await runScheduled(env);

    expect(captureException).toHaveBeenCalledTimes(2);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("image_fallback だけが連続失敗しても通知される", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    const env = cronEnv(fakeKv());
    jobs.resolvePendingImageFallbacks.mockRejectedValue(new Error("d1 down"));

    await runScheduled(env);
    await runScheduled(env);

    expect(jobs.resolveMissingMalIds).toHaveBeenCalledTimes(2);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]![1]?.body as string).toContain(
      "`cron:image_fallback` が 2 回連続で失敗",
    );
  });

  it("DISCORD_WEBHOOK_URL 未設定でも Sentry には送る", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { DB } = cronEnv(fakeKv());
    jobs.resolveMissingMalIds.mockRejectedValue(new Error("kitsu down"));

    await runScheduled({ DB });
    await runScheduled({ DB });

    expect(captureException).toHaveBeenCalledTimes(2);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
