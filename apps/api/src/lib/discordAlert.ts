export const SUPPRESS_SECONDS = 30 * 60;

export type AlertBindings = {
  DISCORD_WEBHOOK_URL?: string;
  ALERT_STATE?: KVNamespace;
  ENVIRONMENT?: string;
};

export type ApiFailure = {
  kind: string;
  status: number;
  route: string;
  method: string;
};

export async function notifyApiFailures(
  env: AlertBindings,
  failures: ApiFailure[],
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const webhookUrl = resolveWebhookUrl(env);
  if (!webhookUrl) return false;
  const now = Date.now();
  const candidates = groupFailures(failures).filter((group) => {
    const key = alertKey(group.failure);
    if ((localSuppressedUntil.get(key) ?? 0) > now) return false;
    localSuppressedUntil.set(key, now + SUPPRESS_SECONDS * 1000);
    return true;
  });
  const fresh: { failure: ApiFailure; count: number }[] = [];
  for (const group of candidates) {
    if (!(await isSuppressed(env, alertKey(group.failure)))) fresh.push(group);
  }
  if (fresh.length === 0) return false;
  await Promise.all(fresh.map((g) => markSent(env, alertKey(g.failure))));

  const lines = [
    `🔴 **[animeishi-api${envLabel(env.ENVIRONMENT)}] API 障害**`,
    ...fresh.map(
      ({ failure, count }) =>
        `\`${failure.method} ${failure.route}\` → ${failure.status}（${failure.kind}）${count > 1 ? ` ×${count}` : ""}`,
    ),
    `詳細は Sentry を確認。同じ障害の通知は${SUPPRESS_SECONDS / 60}分止めます。`,
  ];
  return postAlert(webhookUrl, lines.join("\n"), fetchImpl);
}

export const CRON_FAILURE_THRESHOLD = 2;

const CRON_FAIL_COUNT_TTL_SECONDS = 24 * 60 * 60;

export async function notifyCronFailure(
  env: AlertBindings,
  job: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const webhookUrl = resolveWebhookUrl(env);
  if (!webhookUrl) return false;
  const consecutive = await recordCronFailure(env, job);
  if (consecutive < CRON_FAILURE_THRESHOLD) return false;
  const key = `cron:${job}`;
  const now = Date.now();
  if ((localSuppressedUntil.get(key) ?? 0) > now) return false;
  localSuppressedUntil.set(key, now + SUPPRESS_SECONDS * 1000);
  if (await isSuppressed(env, key)) return false;
  await markSent(env, key);
  return postAlert(
    webhookUrl,
    [
      `🔴 **[animeishi-api${envLabel(env.ENVIRONMENT)}] cron 障害**`,
      `\`cron:${job}\` が ${consecutive} 回連続で失敗`,
      `詳細は Sentry を確認。同じ障害の通知は${SUPPRESS_SECONDS / 60}分止めます。`,
    ].join("\n"),
    fetchImpl,
  );
}

export async function clearCronFailures(
  env: AlertBindings,
  job: string,
): Promise<void> {
  const key = cronFailCountKey(job);
  const hadLocal = localCronFailures.delete(key);
  if (!env.ALERT_STATE) return;
  if (!hadLocal) {
    try {
      if ((await env.ALERT_STATE.get(key)) === null) return;
    } catch (err) {
      logAlertFailure("kv_get", err instanceof Error ? err.name : "Error");
      return;
    }
  }
  try {
    await env.ALERT_STATE.delete(key);
  } catch (err) {
    logAlertFailure("kv_delete", err instanceof Error ? err.name : "Error");
  }
}

export const REPORT_SUPPRESS_SECONDS = 5 * 60;

const REPORT_ALERT_KEY = "user_report";
const REPORT_PENDING_KEY = "user_report_pending";

const REPORT_PENDING_TTL_SECONDS = 24 * 60 * 60;

export async function notifyUserReport(
  env: AlertBindings,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  return notifyBatched(
    env,
    {
      alertKey: REPORT_ALERT_KEY,
      pendingKey: REPORT_PENDING_KEY,
      lines: (pending) => [
        `🔔 **[animeishi-api${envLabel(env.ENVIRONMENT)}] ユーザー通報**`,
        `新しい通報がありました${pending > 0 ? `（直近 ${pending + 1} 件）` : ""}。`,
        `詳細は \`pnpm task reports:list\` で確認。同じ通知は${REPORT_SUPPRESS_SECONDS / 60}分止めます。`,
      ],
    },
    fetchImpl,
  );
}

const FEEDBACK_ALERT_KEY = "feedback";
const FEEDBACK_PENDING_KEY = "feedback_pending";

export async function notifyFeedback(
  env: AlertBindings,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  return notifyBatched(
    env,
    {
      alertKey: FEEDBACK_ALERT_KEY,
      pendingKey: FEEDBACK_PENDING_KEY,
      lines: (pending) => [
        `💬 **[animeishi-api${envLabel(env.ENVIRONMENT)}] 不具合報告・ご意見**`,
        `新しい投稿がありました${pending > 0 ? `（直近 ${pending + 1} 件）` : ""}。`,
        `詳細は \`pnpm task feedback:list\` で確認。同じ通知は${REPORT_SUPPRESS_SECONDS / 60}分止めます。`,
      ],
    },
    fetchImpl,
  );
}

type BatchedAlert = {
  alertKey: string;
  pendingKey: string;
  lines: (pending: number) => string[];
};

async function notifyBatched(
  env: AlertBindings,
  alert: BatchedAlert,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const webhookUrl = resolveWebhookUrl(env);
  if (!webhookUrl) return false;
  const now = Date.now();
  if ((localSuppressedUntil.get(alert.alertKey) ?? 0) <= now) {
    localSuppressedUntil.set(
      alert.alertKey,
      now + REPORT_SUPPRESS_SECONDS * 1000,
    );
    if (!(await isSuppressed(env, alert.alertKey))) {
      await markSent(env, alert.alertKey, REPORT_SUPPRESS_SECONDS);
      const pending = await drainPending(env, alert.pendingKey);
      return postAlert(webhookUrl, alert.lines(pending).join("\n"), fetchImpl);
    }
  }
  await recordPending(env, alert.pendingKey);
  return false;
}

// isolate 内の印（キー → 抑止の期限 ms）。KV の結果整合を補うだけのもの。
const localSuppressedUntil = new Map<string, number>();

const localCronFailures = new Map<string, number>();

const localPending = new Map<string, number>();

export function resetLocalSuppression(): void {
  localSuppressedUntil.clear();
  localCronFailures.clear();
  localPending.clear();
}

function cronFailCountKey(job: string): string {
  return `cron_fail_count:${job}`;
}

async function recordCronFailure(
  env: AlertBindings,
  job: string,
): Promise<number> {
  const key = cronFailCountKey(job);
  if (env.ALERT_STATE) {
    try {
      const stored = Number((await env.ALERT_STATE.get(key)) ?? 0) || 0;
      const count = stored + 1;
      localCronFailures.set(key, count);
      try {
        await env.ALERT_STATE.put(key, String(count), {
          expirationTtl: CRON_FAIL_COUNT_TTL_SECONDS,
        });
      } catch (err) {
        logAlertFailure("kv_put", err instanceof Error ? err.name : "Error");
      }
      return count;
    } catch (err) {
      logAlertFailure("kv_get", err instanceof Error ? err.name : "Error");
    }
  }
  const count = (localCronFailures.get(key) ?? 0) + 1;
  localCronFailures.set(key, count);
  return count;
}

async function recordPending(
  env: AlertBindings,
  pendingKey: string,
): Promise<void> {
  if (env.ALERT_STATE) {
    try {
      const stored = Number((await env.ALERT_STATE.get(pendingKey)) ?? 0) || 0;
      try {
        await env.ALERT_STATE.put(pendingKey, String(stored + 1), {
          expirationTtl: REPORT_PENDING_TTL_SECONDS,
        });
        return;
      } catch (err) {
        logAlertFailure("kv_put", err instanceof Error ? err.name : "Error");
      }
    } catch (err) {
      logAlertFailure("kv_get", err instanceof Error ? err.name : "Error");
    }
  }
  localPending.set(pendingKey, (localPending.get(pendingKey) ?? 0) + 1);
}

async function drainPending(
  env: AlertBindings,
  pendingKey: string,
): Promise<number> {
  const local = localPending.get(pendingKey) ?? 0;
  localPending.delete(pendingKey);
  if (env.ALERT_STATE) {
    try {
      const stored = Number((await env.ALERT_STATE.get(pendingKey)) ?? 0) || 0;
      if (stored > 0) {
        try {
          await env.ALERT_STATE.delete(pendingKey);
        } catch (err) {
          logAlertFailure(
            "kv_delete",
            err instanceof Error ? err.name : "Error",
          );
        }
      }
      return stored + local;
    } catch (err) {
      logAlertFailure("kv_get", err instanceof Error ? err.name : "Error");
    }
  }
  return local;
}

function resolveWebhookUrl(env: AlertBindings): string | null {
  const url = env.DISCORD_WEBHOOK_URL;
  if (!url) {
    logAlertFailure("webhook_config", "not_configured");
    return null;
  }
  try {
    new URL(url);
  } catch {
    logAlertFailure("webhook_config", "invalid_url");
    return null;
  }
  return url;
}

async function postAlert(
  webhookUrl: string,
  content: string,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  try {
    const res = await fetchImpl(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // メンションを解釈させない（@everyone 等が混ざっても通知を飛ばさない）。
      body: JSON.stringify({
        content,
        allowed_mentions: { parse: [] },
      }),
    });
    if (!res.ok) logAlertFailure("webhook", String(res.status));
    return res.ok;
  } catch (err) {
    logAlertFailure("webhook", webhookErrorReason(err, webhookUrl));
    return false;
  }
}

function webhookErrorReason(err: unknown, webhookUrl: string): string {
  if (!(err instanceof Error)) return "Error";
  const fragments = webhookUrl.split("/").filter((s) => s.length >= 8);
  let message = err.message;
  for (const fragment of [webhookUrl, ...fragments]) {
    message = message.split(fragment).join("[webhook_url]");
  }
  return `${err.name}: ${message}`;
}

const SHARED_KINDS = new Set(["annict", "upstream", "db", "auth"]);

export function alertKey(failure: ApiFailure): string {
  const base = `api:${failure.kind}:${failure.status}`;
  return SHARED_KINDS.has(failure.kind)
    ? base
    : `${base}:${failure.method} ${failure.route}`;
}

function envLabel(environment: string | undefined): string {
  return environment && environment !== "production" ? ` ${environment}` : "";
}

function groupFailures(
  failures: ApiFailure[],
): { failure: ApiFailure; count: number }[] {
  const byKey = new Map<string, { failure: ApiFailure; count: number }>();
  for (const failure of failures) {
    const key = alertKey(failure);
    const group = byKey.get(key);
    if (group) group.count += 1;
    else byKey.set(key, { failure, count: 1 });
  }
  return [...byKey.values()];
}

async function isSuppressed(env: AlertBindings, key: string): Promise<boolean> {
  if (!env.ALERT_STATE) return false;
  try {
    return (await env.ALERT_STATE.get(key)) !== null;
  } catch (err) {
    logAlertFailure("kv_get", err instanceof Error ? err.name : "Error");
    return false;
  }
}

async function markSent(
  env: AlertBindings,
  key: string,
  ttlSeconds: number = SUPPRESS_SECONDS,
): Promise<void> {
  if (!env.ALERT_STATE) return;
  try {
    await env.ALERT_STATE.put(key, String(Date.now()), {
      expirationTtl: ttlSeconds,
    });
  } catch (err) {
    logAlertFailure("kv_put", err instanceof Error ? err.name : "Error");
  }
}

function logAlertFailure(op: string, reason: string): void {
  console.warn(
    JSON.stringify({
      level: "warn",
      event: "discord_alert_failed",
      op,
      reason,
    }),
  );
}
