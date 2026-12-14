/** Expo Push API の 1 リクエストに入れられる通知の上限。 */
export const EXPO_PUSH_SEND_BATCH = 100;
/** Expo Push API の receipt 問い合わせ 1 回に入れられる ticket の上限。 */
export const EXPO_PUSH_RECEIPT_BATCH = 1000;

/**
 * このアプリの Expo プロジェクト（app.json の owner と slug）。別プロジェクトの
 * トークンが混ざると Expo はリクエストごと拒否するため、それ以外を見分けて外す。
 */
export const EXPO_EXPERIENCE_ID = "@kou050223/animeishi";

/** 別プロジェクトのトークンとして外したことを表す ticket のエラー。 */
const FOREIGN_PROJECT_ERROR = "ForeignProjectToken";

const SEND_URL = "https://exp.host/--/api/v2/push/send";
const RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

export type ExpoPushMessage = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  sound?: "default";
};

export type ExpoPushTicket =
  | { status: "ok"; id: string }
  | { status: "error"; message?: string; details?: { error?: string } };

export type ExpoPushReceipt =
  | { status: "ok" }
  | { status: "error"; message?: string; details?: { error?: string } };

export type ExpoPushClient = {
  /** messages と同じ順の ticket を返す。100 件ずつリクエストを分ける。 */
  send(messages: readonly ExpoPushMessage[]): Promise<ExpoPushTicket[]>;
  /** 1000 件ずつ問い合わせる。 */
  getReceipts(ids: readonly string[]): Promise<Record<string, ExpoPushReceipt>>;
};

/** このトークンにはもう送れない（端末から消えた・別プロジェクトのもの）。 */
export function isUnusableToken(
  result: ExpoPushTicket | ExpoPushReceipt,
): boolean {
  return (
    result.status === "error" &&
    (result.details?.error === "DeviceNotRegistered" ||
      result.details?.error === FOREIGN_PROJECT_ERROR)
  );
}

type SendResponse = {
  data?: ExpoPushTicket[];
  errors?: { code?: string; details?: Record<string, unknown> }[];
};

/** PUSH_TOO_MANY_EXPERIENCE_IDS のとき、このアプリ以外のプロジェクトのトークンを返す。 */
function foreignTokensOf(res: SendResponse): Set<string> | null {
  const error = res.errors?.find(
    (e) => e.code === "PUSH_TOO_MANY_EXPERIENCE_IDS",
  );
  if (!error?.details || !(EXPO_EXPERIENCE_ID in error.details)) return null;
  const foreign = new Set<string>();
  for (const [experienceId, tokens] of Object.entries(error.details)) {
    if (experienceId === EXPO_EXPERIENCE_ID || !Array.isArray(tokens)) continue;
    for (const token of tokens) {
      if (typeof token === "string") foreign.add(token);
    }
  }
  return foreign;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export function createExpoPushClient(opts: {
  accessToken?: string | undefined;
  fetch?: typeof fetch;
}): ExpoPushClient {
  const fetchImpl = opts.fetch ?? fetch;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  const accessToken = opts.accessToken?.trim();
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  async function post(url: string, body: unknown): Promise<Response> {
    return fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  }

  async function failed(res: Response): Promise<Error> {
    return new Error(`Expo Push API ${res.status}: ${await res.text()}`);
  }

  async function sendBatch(
    batch: readonly ExpoPushMessage[],
    retried = false,
  ): Promise<ExpoPushTicket[]> {
    const res = await post(SEND_URL, batch);
    const body = await res
      .clone()
      .json<SendResponse>()
      .catch((): SendResponse => ({}));
    if (res.ok && body.data) return body.data;

    const foreign = retried ? null : foreignTokensOf(body);
    if (!foreign) throw await failed(res);
    const ours = batch.filter((m) => !foreign.has(m.to));
    const oursTickets = ours.length > 0 ? await sendBatch(ours, true) : [];
    let next = 0;
    return batch.map((m) =>
      foreign.has(m.to)
        ? { status: "error", details: { error: FOREIGN_PROJECT_ERROR } }
        : (oursTickets[next++] ?? { status: "error" }),
    );
  }

  return {
    async send(messages) {
      const tickets: ExpoPushTicket[] = [];
      for (const batch of chunk(messages, EXPO_PUSH_SEND_BATCH)) {
        tickets.push(...(await sendBatch(batch)));
      }
      return tickets;
    },
    async getReceipts(ids) {
      const receipts: Record<string, ExpoPushReceipt> = {};
      for (const batch of chunk(ids, EXPO_PUSH_RECEIPT_BATCH)) {
        const res = await post(RECEIPTS_URL, { ids: batch });
        if (!res.ok) throw await failed(res);
        const body = await res.json<{
          data?: Record<string, ExpoPushReceipt>;
        }>();
        Object.assign(receipts, body.data);
      }
      return receipts;
    },
  };
}
