/** Expo Push API の 1 リクエストに入れられる通知の上限。 */
export const EXPO_PUSH_SEND_BATCH = 100;
/** Expo Push API の receipt 問い合わせ 1 回に入れられる ticket の上限。 */
export const EXPO_PUSH_RECEIPT_BATCH = 1000;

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

export function isDeviceNotRegistered(
  result: ExpoPushTicket | ExpoPushReceipt,
): boolean {
  return (
    result.status === "error" && result.details?.error === "DeviceNotRegistered"
  );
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

  async function post(url: string, body: unknown): Promise<unknown> {
    const res = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`Expo Push API ${res.status}: ${await res.text()}`);
    }
    return ((await res.json()) as { data?: unknown }).data;
  }

  return {
    async send(messages) {
      const tickets: ExpoPushTicket[] = [];
      for (const batch of chunk(messages, EXPO_PUSH_SEND_BATCH)) {
        const data = (await post(SEND_URL, batch)) as ExpoPushTicket[];
        tickets.push(...data);
      }
      return tickets;
    },
    async getReceipts(ids) {
      const receipts: Record<string, ExpoPushReceipt> = {};
      for (const batch of chunk(ids, EXPO_PUSH_RECEIPT_BATCH)) {
        const data = (await post(RECEIPTS_URL, { ids: batch })) as Record<
          string,
          ExpoPushReceipt
        >;
        Object.assign(receipts, data);
      }
      return receipts;
    },
  };
}
