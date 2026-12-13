import AsyncStorage from "@react-native-async-storage/async-storage";
import type { MiniMeishi } from "@mobile/features/friends/qrParser";

const STORAGE_KEY = "exchangeQueue:v1";

export type ExchangeQueueItem = {
  id: string;
  friendId: string;
  qrToken?: string | undefined;
  offlineToken?: string | undefined;
  miniMeishi?: MiniMeishi | undefined;
  scannedAt: string;
};

export type NewExchangeQueueItem = Omit<
  ExchangeQueueItem,
  "id" | "scannedAt"
> & {
  scannedAt?: string | undefined;
};

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return `${Date.now()}-${idCounter}`;
}

export async function readExchangeQueue(): Promise<ExchangeQueueItem[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ExchangeQueueItem =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as ExchangeQueueItem).id === "string" &&
        typeof (item as ExchangeQueueItem).friendId === "string" &&
        typeof (item as ExchangeQueueItem).scannedAt === "string",
    );
  } catch {
    return [];
  }
}

export async function enqueueExchange(
  item: NewExchangeQueueItem,
): Promise<ExchangeQueueItem> {
  const queue = await readExchangeQueue();
  const entry: ExchangeQueueItem = {
    ...item,
    scannedAt: item.scannedAt ?? new Date().toISOString(),
    id: nextId(),
  };
  const next = [
    ...queue.filter((queued) => queued.friendId !== item.friendId),
    entry,
  ];
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return entry;
}

async function removeExchangeItems(ids: ReadonlySet<string>): Promise<void> {
  const queue = await readExchangeQueue();
  const next = queue.filter((item) => !ids.has(item.id));
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export type ExchangeSendOutcome = "sent" | "discard" | "retry";

export type FlushExchangeResult = {
  sent: ExchangeQueueItem[];
  discarded: ExchangeQueueItem[];
  remaining: number;
};

export async function flushExchangeQueue(options: {
  send: (item: ExchangeQueueItem) => Promise<ExchangeSendOutcome>;
}): Promise<FlushExchangeResult> {
  const queue = await readExchangeQueue();
  const sent: ExchangeQueueItem[] = [];
  const discarded: ExchangeQueueItem[] = [];
  const removedIds = new Set<string>();

  for (const item of queue) {
    let outcome: ExchangeSendOutcome;
    try {
      outcome = await options.send(item);
    } catch {
      outcome = "retry";
    }
    if (outcome === "retry") break;
    removedIds.add(item.id);
    (outcome === "sent" ? sent : discarded).push(item);
  }

  if (removedIds.size > 0) {
    await removeExchangeItems(removedIds);
  }
  return { sent, discarded, remaining: queue.length - removedIds.size };
}
