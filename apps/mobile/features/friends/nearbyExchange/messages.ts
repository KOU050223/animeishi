export type NearbyMessage =
  | { kind: "data"; url: string }
  | { kind: "request" }
  | { kind: "accept" }
  | { kind: "decline" }
  | { kind: "cancel" };

const VERSION = 1;
const SIGNAL_KINDS = new Set(["request", "accept", "decline", "cancel"]);

export function encodeNearbyMessage(message: NearbyMessage): string {
  return JSON.stringify({ v: VERSION, ...message });
}

export function decodeNearbyMessage(raw: string): NearbyMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { v, kind, url } = value as Record<string, unknown>;
  if (v !== VERSION || typeof kind !== "string") return null;
  if (kind === "data") {
    return typeof url === "string" ? { kind: "data", url } : null;
  }
  return SIGNAL_KINDS.has(kind) ? ({ kind } as NearbyMessage) : null;
}
